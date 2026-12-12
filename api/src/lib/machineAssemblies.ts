/**
 * Storage of machines' assemblies (shared/src/machineAssembly.ts): under each machine's id in
 * `machine-assemblies/`, the machine's copy of an assembly instruction and, beside it, the
 * sign-offs of its steps.
 *
 * Each blob carries a few numbers in its metadata, so the machines' dashboard is one listing of
 * the container instead of two downloads per instruction: the copy what it is and how large (its
 * name, revision, tasks, steps and minutes), the sign-offs how much of that copy is signed. A
 * blob written before the dashboard existed has none and is read in full, once: reading it
 * writes its metadata.
 */
import type { InvocationContext } from '@azure/functions';
import { isRestError } from '@azure/storage-blob';
import {
  assemblyProgress,
  AssemblySignOffsSchema,
  blobNames,
  CONTAINERS,
  DashboardAssemblySchema,
  ID_PATTERN,
  MachineAssemblySchema,
  newId,
  type AssemblySignOffs,
  type DashboardAssembly,
  type Machine,
  type MachineAssembly,
  type Template,
} from '@modig/shared';
import { z } from 'zod';
import { BadRequestError, ConflictError, NotFoundError, PreconditionFailedError } from './http';
import {
  containerClient,
  ensureStorage,
  listBlobNames,
  readJson,
  writeJson,
  type WriteConditions,
} from './storage';
import { latestRevisionNumber, loadLatestPublished, loadTemplate } from './templates';

const { machineAssemblies: container } = CONTAINERS;

export function assemblyNotFound(): NotFoundError {
  return new NotFoundError('This machine does not have that assembly instruction.');
}

export async function loadMachineAssembly(
  machineId: string,
  id: string,
): Promise<MachineAssembly | null> {
  const stored = await readJson(
    container,
    blobNames.machineAssembly(machineId, id),
    MachineAssemblySchema,
  );
  return stored?.data ?? null;
}

/** Writes the copy with what the dashboard lists of it as metadata. */
export async function writeMachineAssembly(
  assembly: MachineAssembly,
  conditions: WriteConditions = {},
): Promise<void> {
  await writeJson(
    container,
    blobNames.machineAssembly(assembly.machineRef, assembly.id),
    assembly,
    {
      ...conditions,
      metadata: sizeMetadata(assembly),
    },
  );
}

/** Every assembly of the machine, in the order they were bound. */
export async function loadMachineAssemblies(machineId: string): Promise<MachineAssembly[]> {
  const names = await listBlobNames(container, `${machineId}/`);
  const ids = names.flatMap((name) => {
    const match = blobNames.machineAssemblyPattern.exec(name);
    return match?.[1] && !name.endsWith('.signoffs.json') ? [match[1]] : [];
  });
  const loaded = await Promise.all(ids.map((id) => loadMachineAssembly(machineId, id)));
  return loaded
    .filter((assembly) => assembly !== null)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

/** The sign-offs of an assembly; none yet until the first step is signed. */
export async function loadSignOffs(machineId: string, id: string): Promise<AssemblySignOffs> {
  return (await readSignOffs(machineId, id))?.data ?? {};
}

function readSignOffs(machineId: string, id: string) {
  return readJson(
    container,
    blobNames.machineAssemblySignOffs(machineId, id),
    AssemblySignOffsSchema,
  );
}

/**
 * The published assembly instruction a machine is to get a copy of, checked: it exists, is an
 * assembly instruction, is published and is of the machine's model, or of a general card (any
 * machine may get one of those).
 */
export async function assemblyRevision(
  machine: Pick<Machine, 'modelCode'>,
  templateId: string,
): Promise<Template> {
  const template = await loadTemplate(templateId);
  if (!template || template.draft.kind !== 'assembly') {
    throw new NotFoundError('This assembly instruction does not exist.');
  }
  const revision = await loadLatestPublished(template);
  if (!revision) {
    throw new ConflictError(`Publish “${template.draft.name || 'the instruction'}” first.`);
  }
  if (revision.modelCode !== undefined && revision.modelCode !== machine.modelCode) {
    throw new BadRequestError(`“${revision.name}” is not an instruction of this machine's model.`);
  }
  return revision;
}

/** The machine's own copy of that revision, not signed yet. */
export function newMachineAssembly(
  machine: Pick<Machine, 'id' | 'modelCode'>,
  revision: Template,
  by: string,
): MachineAssembly {
  const now = new Date().toISOString();
  return {
    id: newId(),
    machineRef: machine.id,
    templateId: revision.id,
    templateRevision: revision.revision,
    name: revision.name,
    // The machine's: a general card's instruction has none of its own.
    modelCode: machine.modelCode,
    sections: revision.sections,
    createdAt: now,
    createdBy: by,
    updatedAt: now,
    updatedBy: by,
  };
}

/** A change that lost to another one this many times in a row gives up (503 to the caller). */
const ATTEMPTS = 6;

/**
 * Changes the sign-offs: `change` gets the latest version and returns the next one (the same
 * object for no change). Written only over the version it was made from; when someone else signed
 * in between, it is made again from theirs. So people signing at once all keep their sign-offs.
 */
export async function changeSignOffs(
  assembly: MachineAssembly,
  change: (current: AssemblySignOffs) => AssemblySignOffs,
): Promise<AssemblySignOffs> {
  const { machineRef: machineId, id } = assembly;
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const stored = await readSignOffs(machineId, id);
    const current = stored?.data ?? {};
    const next = change(current);
    if (next === current) return current;
    try {
      await writeJson(container, blobNames.machineAssemblySignOffs(machineId, id), next, {
        ...(stored ? { ifMatch: stored.etag } : { ifNoneMatch: '*' as const }),
        metadata: signedMetadata(assembly, next),
      });
      return next;
    } catch (error) {
      // Someone else's sign-off got there first: again, from theirs.
      if (!(error instanceof PreconditionFailedError || error instanceof ConflictError)) {
        throw error;
      }
    }
  }
  throw new ConflictError('Too many people are signing at once. Try again in a moment.');
}

// ---------------------------------------------------------------------------------------------
// The dashboard's numbers, kept in the blobs' metadata
// ---------------------------------------------------------------------------------------------

/** On the copy: what it is and how large. On the sign-offs: how much of the copy is signed. */
const SIZE_KEY = 'assembly';
const SIGNED_KEY = 'signed';

const SizeSchema = DashboardAssemblySchema.pick({
  templateId: true,
  templateRevision: true,
  name: true,
  tasks: true,
  steps: true,
  minutes: true,
}).extend({ createdAt: z.string(), updatedAt: z.string() });
type Size = z.infer<typeof SizeSchema>;

const SignedSchema = DashboardAssemblySchema.pick({
  tasksDone: true,
  signed: true,
  minutesSigned: true,
  lastSignedAt: true,
}).extend({
  /**
   * The copy's `updatedAt` these numbers were counted against: an update to a newer revision
   * changes which steps count, and makes them stale until they are counted again.
   */
  of: z.string(),
});
type Signed = z.infer<typeof SignedSchema>;

/** Metadata travels as headers: ASCII only, so the JSON is URI-encoded (as a machine's is). */
const encode = (value: unknown) => encodeURIComponent(JSON.stringify(value));

function decode<T>(schema: z.ZodType<T>, value: string | undefined): T | null {
  if (!value) return null;
  try {
    const result = schema.safeParse(JSON.parse(decodeURIComponent(value)));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

function sizeOf(assembly: MachineAssembly): Size {
  const progress = assemblyProgress(assembly.sections, {});
  return {
    templateId: assembly.templateId,
    templateRevision: assembly.templateRevision,
    name: assembly.name,
    tasks: progress.tasks.length,
    steps: progress.steps,
    minutes: progress.minutes,
    createdAt: assembly.createdAt,
    updatedAt: assembly.updatedAt,
  };
}

function signedOf(assembly: MachineAssembly, signOffs: AssemblySignOffs): Signed {
  const progress = assemblyProgress(assembly.sections, signOffs);
  return {
    of: assembly.updatedAt,
    tasksDone: progress.tasksDone,
    signed: progress.signed,
    minutesSigned: progress.minutesSigned,
    ...(progress.lastSignedAt && { lastSignedAt: progress.lastSignedAt }),
  };
}

const sizeMetadata = (assembly: MachineAssembly) => ({ [SIZE_KEY]: encode(sizeOf(assembly)) });
const signedMetadata = (assembly: MachineAssembly, signOffs: AssemblySignOffs) => ({
  [SIGNED_KEY]: encode(signedOf(assembly, signOffs)),
});

const NOTHING_SIGNED = { tasksDone: 0, signed: 0, minutesSigned: 0 };

/**
 * Counts the sign-offs against the copy as it is now and keeps the numbers on the sign-offs:
 * after the copy was brought up to a newer revision, whose steps are the ones that count. Best
 * effort: without it the dashboard reads both blobs and counts itself.
 */
export async function refreshSigned(assembly: MachineAssembly): Promise<void> {
  try {
    const stored = await readSignOffs(assembly.machineRef, assembly.id);
    if (stored) await storeSigned(assembly, stored);
  } catch {
    // Counted again when the dashboard next reads it.
  }
}

/** Sets the numbers on the sign-offs as they were read; left alone if someone signed since. */
async function storeSigned(
  assembly: MachineAssembly,
  stored: { data: AssemblySignOffs; etag: string },
): Promise<void> {
  await containerClient(container)
    .getBlobClient(blobNames.machineAssemblySignOffs(assembly.machineRef, assembly.id))
    .setMetadata(signedMetadata(assembly, stored.data), { conditions: { ifMatch: stored.etag } });
}

/**
 * Every machine's assembly instructions with how far each has come, by machine id and in the
 * order they were bound: one listing of the container. An instruction whose numbers are missing
 * or stale is read in full and its numbers are stored for the next time.
 */
export async function loadDashboardAssemblies(): Promise<Map<string, DashboardAssembly[]>> {
  await ensureStorage();
  type Listed = { machineId: string; id: string; size: Size | null };
  const copies: Listed[] = [];
  /** By `{machineId}/{id}`: the sign-offs blob's numbers; null when it has none. */
  const signed = new Map<string, Signed | null>();
  for await (const blob of containerClient(container).listBlobsFlat({ includeMetadata: true })) {
    const [machineId, file, ...rest] = blob.name.split('/');
    if (!machineId || !file || rest.length > 0 || !ID_PATTERN.test(machineId)) continue;
    if (file.endsWith('.signoffs.json')) {
      const id = file.slice(0, -'.signoffs.json'.length);
      signed.set(`${machineId}/${id}`, decode(SignedSchema, blob.metadata?.[SIGNED_KEY]));
    } else if (file.endsWith('.json')) {
      const id = file.slice(0, -'.json'.length);
      if (ID_PATTERN.test(id)) {
        copies.push({ machineId, id, size: decode(SizeSchema, blob.metadata?.[SIZE_KEY]) });
      }
    }
  }

  const rows = await Promise.all(
    copies.map(async ({ machineId, id, size }) => {
      const key = `${machineId}/${id}`;
      const numbers = signed.get(key);
      // Listed and counted against this version of the copy: nothing to download.
      if (size && (numbers === undefined || numbers?.of === size.updatedAt)) {
        const { createdAt, updatedAt: _updatedAt, ...shown } = size;
        const { of: _of, ...progress } = numbers ?? { of: '', ...NOTHING_SIGNED };
        return { machineId, createdAt, row: { id, ...shown, ...progress } };
      }
      return readDashboardAssembly(machineId, id);
    }),
  );

  const byMachine = new Map<string, { createdAt: string; row: DashboardAssembly }[]>();
  for (const entry of rows) {
    if (!entry) continue;
    byMachine.set(entry.machineId, [...(byMachine.get(entry.machineId) ?? []), entry]);
  }
  return new Map(
    [...byMachine].map(([machineId, entries]) => [
      machineId,
      entries
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.row.id.localeCompare(b.row.id))
        .map((entry) => entry.row),
    ]),
  );
}

/** Reads the copy and its sign-offs, counts, and stores the numbers on both (best effort). */
async function readDashboardAssembly(
  machineId: string,
  id: string,
): Promise<{ machineId: string; createdAt: string; row: DashboardAssembly } | null> {
  const [copy, signOffs] = await Promise.all([
    readJson(container, blobNames.machineAssembly(machineId, id), MachineAssemblySchema),
    readSignOffs(machineId, id),
  ]);
  if (!copy) return null; // removed since it was listed
  const assembly = copy.data;
  const blobs = containerClient(container);
  await Promise.all([
    blobs
      .getBlobClient(blobNames.machineAssembly(machineId, id))
      .setMetadata(sizeMetadata(assembly), { conditions: { ifMatch: copy.etag } }),
    signOffs && storeSigned(assembly, signOffs),
  ]).catch((error: unknown) => {
    // Changed or removed in between: its next reader stores them.
    if (!isRestError(error)) throw error;
  });
  const { createdAt, updatedAt: _updatedAt, ...shown } = sizeOf(assembly);
  const { of: _of, ...progress } = signedOf(assembly, signOffs?.data ?? {});
  return { machineId, createdAt, row: { id, ...shown, ...progress } };
}

/** The instruction's latest published revision, or null when it is gone or never published. */
export async function latestRevisionOf(templateId: string): Promise<number | null> {
  return latestRevisionNumber(templateId);
}

/** Deletes an assembly with its sign-offs. */
export async function deleteMachineAssembly(machineId: string, id: string): Promise<void> {
  await ensureStorage();
  const blobs = containerClient(container);
  await blobs.getBlobClient(blobNames.machineAssembly(machineId, id)).deleteIfExists();
  await blobs.getBlobClient(blobNames.machineAssemblySignOffs(machineId, id)).deleteIfExists();
}

/**
 * Deletes everything a deleted machine had here. Best effort: the machine is already gone, and
 * what is left behind is listed under no machine.
 */
export async function deleteAssembliesOf(
  machineId: string,
  context: InvocationContext,
): Promise<void> {
  try {
    const names = await listBlobNames(container, `${machineId}/`);
    const blobs = containerClient(container);
    await Promise.all(names.map((name) => blobs.getBlobClient(name).deleteIfExists()));
  } catch (error) {
    context.warn(`Deleted machine ${machineId}; deleting its assemblies failed`, error);
  }
}
