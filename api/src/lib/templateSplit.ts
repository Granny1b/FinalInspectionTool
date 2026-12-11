/**
 * Machine templates and their final inspections used to be one stored document: a template of
 * kind `final` without a parent was the machine template (name, model, picture) and its sections
 * were its one final inspection. Now a machine template (kind `machine`) only holds a model's
 * documents, and a final inspection is a document of its own under it (kind `final` with a
 * `parentId`), as a quality check is, so a model can have several.
 *
 * `splitTemplate` turns a document of the old shape into the new one, the first time the API
 * meets it (templates.ts, on every read):
 *
 *  - One with a final inspection (a checklist begun, or anything published) stays that final
 *    inspection, under its id: its revisions, the inspections made from it, their rows in
 *    Insights and the requests about it all keep pointing at it. A new machine template takes
 *    over its name, model and picture, its quality checks and their order.
 *  - One without is the machine template already, and only changes its kind.
 *
 * Every step can be repeated: the new machine template's id follows from the old document's
 * (`holderIdOf`), nothing is created twice, and the old document is marked as split last. A split
 * interrupted halfway, or run by two requests at once, is completed by the next read.
 */
import { createHash } from 'node:crypto';
import {
  blobNames,
  CONTAINERS,
  isUnsplitTemplate,
  machineTemplateName,
  QualityCheckOrderSchema,
  TemplateSchema,
  type Template,
} from '@modig/shared';
import { ConflictError, PreconditionFailedError } from './http';
import { containerClient, listBlobNames, readJson, writeJson } from './storage';

const { templates, config } = CONTAINERS;

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

/**
 * The id of the machine template made for the old document `id`: always the same one, so a split
 * that is run again finds what it made the first time. 16 characters, like any id.
 */
export function holderIdOf(id: string): string {
  const hash = createHash('sha256').update(`machine-template-of:${id}`).digest();
  return Array.from(hash.subarray(0, 16), (byte) => ALPHABET[byte % ALPHABET.length]).join('');
}

/** How often a step is tried again when someone saved the document it was about to write. */
const ATTEMPTS = 5;

const running = new Map<string, Promise<void>>();

/**
 * Splits the old-style document `id` (see the top of the file). Does nothing when it is gone or
 * split already. Requests that meet the same document at once share one run.
 */
export function splitTemplate(id: string): Promise<void> {
  let run = running.get(id);
  if (!run) {
    run = split(id).finally(() => running.delete(id));
    running.set(id, run);
  }
  return run;
}

async function split(id: string): Promise<void> {
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const stored = await readJson(templates, blobNames.templateDraft(id), TemplateSchema);
    if (!stored || !isUnsplitTemplate(stored.data)) return;
    const old = stored.data;
    // What the machine is called, without the words a template had when it was only that.
    const name = machineTemplateName(old.name) || old.name;
    try {
      if (old.sections.length === 0 && !(await hasRevisions(id))) {
        const machine: Template = { ...old, kind: 'machine', name };
        await writeJson(templates, blobNames.templateDraft(id), machine, { ifMatch: stored.etag });
        return;
      }
      const holderId = holderIdOf(id);
      const { coverImageId, ...document } = old;
      const holder: Template = TemplateSchema.parse({
        id: holderId,
        kind: 'machine',
        name,
        modelCode: old.modelCode,
        ...(coverImageId && { coverImageId }),
        revision: 1,
        status: 'draft',
        sections: [],
        updatedAt: old.updatedAt,
        updatedBy: old.updatedBy,
      });
      await writeJson(templates, blobNames.templateDraft(holderId), holder, {
        ifNoneMatch: '*',
      }).catch(unlessThere);
      await moveQualityChecks(id, holderId);
      await moveQualityCheckOrder(id, holderId);
      // Last: from here on the document is a final inspection, and no read splits it again.
      const inspection: Template = { ...document, kind: 'final', parentId: holderId };
      await writeJson(templates, blobNames.templateDraft(id), inspection, {
        ifMatch: stored.etag,
      });
      return;
    } catch (error) {
      // Saved (or split by another request) since it was read: read again.
      if (!(error instanceof PreconditionFailedError)) throw error;
    }
  }
  throw new Error(`templates/${blobNames.templateDraft(id)} kept changing while it was split`);
}

/** For `.catch`: a blob that was to be created is there already, from an earlier run. */
function unlessThere(error: unknown): void {
  if (!(error instanceof ConflictError)) throw error;
}

async function hasRevisions(id: string): Promise<boolean> {
  const names = await listBlobNames(templates, `${id}/`);
  return names.some((name) => blobNames.templateRevisionPattern.test(name.slice(id.length + 1)));
}

/** The quality checks kept under the old document now belong to its machine template. */
async function moveQualityChecks(from: string, to: string): Promise<void> {
  const ids = new Set<string>();
  for (const name of await listBlobNames(templates)) {
    const [id, file, ...rest] = name.split('/');
    if (id && rest.length === 0 && file !== undefined && blobNames.templateDraft(id) === name) {
      ids.add(id);
    }
  }
  await Promise.all(
    [...ids].map(async (id) => {
      for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
        const stored = await readJson(templates, blobNames.templateDraft(id), TemplateSchema);
        if (stored?.data.kind !== 'quality' || stored.data.parentId !== from) return;
        const moved: Template = { ...stored.data, parentId: to };
        try {
          await writeJson(templates, blobNames.templateDraft(id), moved, { ifMatch: stored.etag });
          return;
        } catch (error) {
          if (!(error instanceof PreconditionFailedError)) throw error;
        }
      }
      throw new Error(`templates/${blobNames.templateDraft(id)} kept changing while it was moved`);
    }),
  );
}

/** The order of those quality checks, likewise. */
async function moveQualityCheckOrder(from: string, to: string): Promise<void> {
  const order = await readJson(config, blobNames.qualityCheckOrder(from), QualityCheckOrderSchema);
  if (!order) return;
  await writeJson(config, blobNames.qualityCheckOrder(to), order.data, {
    ifNoneMatch: '*',
  }).catch(unlessThere);
  await containerClient(config).getBlobClient(blobNames.qualityCheckOrder(from)).deleteIfExists();
}
