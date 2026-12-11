/**
 * Writes the seed into blob/table storage. Idempotent, so `npm run dev` can run it every time:
 * containers, the table and the settings are created when missing, and the RigiMill MG machine
 * template with its final inspection is imported once. Nothing that already exists is changed.
 * Assumes a single writer.
 *
 * Uses the Azure SDKs directly — the API's storage helpers live in another workspace.
 */
import { text } from 'node:stream/consumers';
import { TableClient } from '@azure/data-tables';
import {
  BlobServiceClient,
  isRestError,
  type BlobRequestConditions,
  type BlockBlobClient,
  type ContainerClient,
} from '@azure/storage-blob';
import {
  blobNames,
  CONTAINERS,
  DEVIATIONS_TABLE,
  newId,
  TemplateSchema,
  type Template,
} from '@modig/shared';
import {
  buildSettings,
  buildTemplateDocuments,
  draftOf,
  machineTemplateOf,
  TEMPLATE_MODEL_CODE,
} from './build-documents';
import type { ParsedWorkbook } from './parse-workbook';

export type Storage = { blobService: BlobServiceClient; deviations: TableClient };

export type SeedReport = {
  createdContainers: string[];
  settings: { action: 'created'; modelCodes: string[] } | { action: 'unchanged' };
  template:
    | {
        /** `resumed`: an earlier run stopped between its writes; now completed. */
        action: 'created' | 'resumed';
        /** The final inspection. */
        templateId: string;
        /** The machine template it is kept under; none for one from before there were any. */
        machineTemplateId?: string;
        publishedRevision: number;
        draftRevision: number;
      }
    /** `templateId`: the model's final inspection, or its machine template when it has none. */
    | { action: 'skipped'; templateId: string };
};

/** Fail within seconds when Azurite isn't running instead of the SDK default (~16 s of retries). */
const RETRY = { retryDelayInMs: 500, maxRetryDelayInMs: 2000 };

export function connectStorage(connectionString: string): Storage {
  const blobService = BlobServiceClient.fromConnectionString(connectionString, {
    retryOptions: { ...RETRY, maxTries: 3 },
  });
  const deviations = TableClient.fromConnectionString(connectionString, DEVIATIONS_TABLE, {
    // Azurite speaks plain http, which the Tables SDK refuses unless allowed. Blob and table
    // endpoints share a protocol in every real setup.
    allowInsecureConnection: blobService.url.startsWith('http://'),
    retryOptions: { ...RETRY, maxRetries: 2 },
  });
  return { blobService, deviations };
}

/** Account and endpoints for the log — never the key, and no SAS query string. */
export function describeStorage({ blobService, deviations }: Storage): string {
  return `account ${blobService.accountName} · blob ${withoutQuery(blobService.url)} · table ${withoutQuery(deviations.url)}`;
}

export async function writeSeed(
  storage: Storage,
  parsed: ParsedWorkbook,
  options: { sourceFile: string; now?: Date },
): Promise<SeedReport> {
  const now = (options.now ?? new Date()).toISOString();
  const createdContainers: string[] = [];
  for (const name of Object.values(CONTAINERS)) {
    const { succeeded } = await storage.blobService.getContainerClient(name).createIfNotExists();
    if (succeeded) createdContainers.push(name);
  }
  await storage.deviations.createTable(); // no-op when it exists

  const settings = await seedSettings(
    storage.blobService.getContainerClient(CONTAINERS.config),
    parsed,
    now,
  );
  const template = await seedTemplate(
    storage.blobService.getContainerClient(CONTAINERS.templates),
    parsed,
    options.sourceFile,
    now,
  );
  return { createdContainers, settings, template };
}

/**
 * Create the settings on the first run only. After that they belong to the admins and are never
 * touched, so a model they removed or recoded stays that way.
 */
async function seedSettings(
  config: ContainerClient,
  parsed: ParsedWorkbook,
  now: string,
): Promise<SeedReport['settings']> {
  const settings = buildSettings(parsed, now);
  try {
    await writeJson(config.getBlockBlobClient(blobNames.settings), settings, { ifNoneMatch: '*' });
  } catch (error) {
    if (isRestError(error) && error.code === 'BlobAlreadyExists') return { action: 'unchanged' };
    throw error;
  }
  return { action: 'created', modelCodes: settings.machineModels.map((m) => m.code) };
}

/**
 * Import the machine template and its final inspection unless the model has a template already
 * (whatever its content). An import that stopped between its writes is completed.
 */
async function seedTemplate(
  templates: ContainerClient,
  parsed: ParsedWorkbook,
  sourceFile: string,
  now: string,
): Promise<SeedReport['template']> {
  const create = { ifNoneMatch: '*' };
  const existing = await findTemplate(templates, TEMPLATE_MODEL_CODE);
  if (existing?.unfinished) {
    // Built from what is stored, not the workbook: parsing again would mint new item ids.
    const { published, draft, machine } = existing.unfinished;
    if (published) {
      await writeJson(
        templates.getBlockBlobClient(blobNames.templateDraft(draft.id)),
        draft,
        create,
      );
    }
    if (machine) {
      await writeJson(
        templates.getBlockBlobClient(blobNames.templateDraft(machine.id)),
        machine,
        create,
      );
    }
    return {
      action: 'resumed',
      templateId: draft.id,
      ...(draft.parentId && { machineTemplateId: draft.parentId }),
      publishedRevision: draft.revision - 1,
      draftRevision: draft.revision,
    };
  }
  if (existing) return { action: 'skipped', templateId: existing.templateId };

  const { machine, published, draft } = buildTemplateDocuments(parsed, {
    machineTemplateId: newId(),
    templateId: newId(),
    sourceFile,
    now,
  });
  await writeJson(
    templates.getBlockBlobClient(blobNames.templateRevision(published.id, published.revision)),
    published,
    create,
  );
  await writeJson(templates.getBlockBlobClient(blobNames.templateDraft(draft.id)), draft, create);
  // Written last: the machine template is what marks the import as done (see findTemplate).
  await writeJson(
    templates.getBlockBlobClient(blobNames.templateDraft(machine.id)),
    machine,
    create,
  );
  return {
    action: 'created',
    templateId: published.id,
    machineTemplateId: machine.id,
    publishedRevision: published.revision,
    draftRevision: draft.revision,
  };
}

type Found = {
  templateId: string;
  /**
   * What an import that stopped left to write: the final inspection's draft (when only its
   * `published` revision is there) and the machine template it is kept under.
   */
  unfinished?: { published?: Template; draft: Template; machine?: Template };
};

/**
 * The model's template. Normally its final inspection: one with a draft for that model, or whose
 * first published revision was for it (an admin may have moved the seeded template to another
 * model since; its revisions never change), whose machine template is there too. One from before
 * a final inspection was kept under a machine template has none and needs none: the app makes it
 * when the template is first read. Failing that, the model's machine template (an admin's own,
 * or the seeded one after its final inspection was deleted). Failing that too, a published
 * revision whose template has no draft, which is an import that stopped between its writes.
 */
async function findTemplate(
  templates: ContainerClient,
  modelCode: string,
): Promise<Found | undefined> {
  const drafts: string[] = [];
  const firstRevision = new Map<string, number>();
  const latestRevision = new Map<string, number>();
  for await (const { name } of templates.listBlobsFlat()) {
    const [templateId = '', file = ''] = name.split('/');
    if (name === blobNames.templateDraft(templateId)) drafts.push(templateId);
    const revision = Number(blobNames.templateRevisionPattern.exec(file)?.[1] ?? 0);
    if (revision > 0 && name === blobNames.templateRevision(templateId, revision)) {
      firstRevision.set(templateId, Math.min(revision, firstRevision.get(templateId) ?? revision));
      latestRevision.set(templateId, Math.max(revision, latestRevision.get(templateId) ?? 0));
    }
  }

  // A quality check has its machine's model too, but it is not the model's template.
  const modelOf = async (blobName: string, kind: Template['kind']) => {
    const parsed = TemplateSchema.pick({ modelCode: true, kind: true }).safeParse(
      (await readJson(templates.getBlockBlobClient(blobName)))?.json,
    );
    return parsed.success && parsed.data.kind === kind ? parsed.data.modelCode : undefined;
  };
  /** The machine template a final inspection still lacks, if its import stopped before it. */
  const missingMachine = (draft: Template): Template | undefined =>
    draft.parentId && !drafts.includes(draft.parentId)
      ? machineTemplateOf(draft, draft.parentId)
      : undefined;

  for (const templateId of drafts) {
    const first = firstRevision.get(templateId);
    const isFinal =
      (await modelOf(blobNames.templateDraft(templateId), 'final')) === modelCode ||
      (first !== undefined &&
        (await modelOf(blobNames.templateRevision(templateId, first), 'final')) === modelCode);
    if (!isFinal) continue;
    const draft = TemplateSchema.safeParse(
      (await readJson(templates.getBlockBlobClient(blobNames.templateDraft(templateId))))?.json,
    );
    const machine = draft.success ? missingMachine(draft.data) : undefined;
    return machine && draft.success
      ? { templateId, unfinished: { draft: draft.data, machine } }
      : { templateId };
  }
  for (const templateId of drafts) {
    if ((await modelOf(blobNames.templateDraft(templateId), 'machine')) === modelCode) {
      return { templateId };
    }
  }
  for (const [templateId, revision] of latestRevision) {
    if (drafts.includes(templateId)) continue;
    const blob = templates.getBlockBlobClient(blobNames.templateRevision(templateId, revision));
    const parsed = TemplateSchema.safeParse((await readJson(blob))?.json);
    if (
      parsed.success &&
      parsed.data.kind === 'final' &&
      parsed.data.id === templateId &&
      parsed.data.modelCode === modelCode
    ) {
      const draft = draftOf(parsed.data);
      const machine = missingMachine(draft);
      return {
        templateId,
        unfinished: { published: parsed.data, draft, ...(machine && { machine }) },
      };
    }
  }
  return undefined;
}

async function readJson(
  blob: BlockBlobClient,
): Promise<{ json: unknown; etag: string } | undefined> {
  let body: string;
  let etag: string | undefined;
  try {
    const response = await blob.download();
    etag = response.etag;
    body = response.readableStreamBody ? await text(response.readableStreamBody) : '';
  } catch (error) {
    if (isRestError(error) && error.statusCode === 404) return undefined;
    throw error;
  }
  if (!etag) throw new Error(`${blobPath(blob)}: storage returned no ETag`);
  try {
    return { json: JSON.parse(body), etag };
  } catch {
    throw new Error(`${blobPath(blob)} is not valid JSON`);
  }
}

async function writeJson(
  blob: BlockBlobClient,
  document: object,
  conditions: BlobRequestConditions,
): Promise<void> {
  // Indented so the blobs stay readable in Storage Explorer; they are small.
  const body = JSON.stringify(document, null, 2);
  await blob.upload(body, Buffer.byteLength(body), {
    blobHTTPHeaders: { blobContentType: 'application/json' },
    conditions,
  });
}

function blobPath(blob: BlockBlobClient): string {
  return `${blob.containerName}/${blob.name}`;
}

function withoutQuery(url: string): string {
  const { origin, pathname } = new URL(url);
  return `${origin}${pathname}`;
}
