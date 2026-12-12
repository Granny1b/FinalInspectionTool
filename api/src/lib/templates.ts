/**
 * Template storage (brief §3): `templates/{id}/draft.json` is the one draft that is edited and
 * `templates/{id}/rev-{n}.json` are the immutable published revisions. Revision numbers always
 * come from the blob listing, never from the number stored in a draft.
 *
 * A machine template (kind `machine`) holds a model's documents and is never published. Final
 * inspections and quality checks are documents under one (`parentId`); the model they are for,
 * and the picture on a final inspection's front page, are their machine template's, read from it
 * each time (`underHolder`) and not from what the document recorded. Documents stored before
 * machine templates and final inspections were told apart are split when they are first read
 * (templateSplit.ts).
 */
import type { InvocationContext } from '@azure/functions';
import { isRestError } from '@azure/storage-blob';
import {
  blobNames,
  checklistIds,
  CONTAINERS,
  hasUnpublishedChanges,
  isUnsplitTemplate,
  QualityCheckOrderSchema,
  TemplateSchema,
  totalHours,
  totalMinutes,
  type Section,
  type Template,
  type TemplateDetail,
  type TemplateRevisionInfo,
  type TemplateSummary,
} from '@modig/shared';
import { BadRequestError, NotFoundError, PreconditionFailedError } from './http';
import { loadPublishRequest } from './publishRequests';
import { splitTemplate } from './templateSplit';
import {
  containerClient,
  ensureStorage,
  listBlobNames,
  readJson,
  writeJson,
  type WriteConditions,
} from './storage';

const { templates } = CONTAINERS;

export type StoredTemplate = {
  id: string;
  /** The stored draft, with `revision` normalised to latest published + 1. */
  draft: Template;
  /** The draft blob's ETag. */
  etag: string;
  /** Published revision numbers, ascending. */
  revisions: number[];
  /**
   * The machine template a final inspection or a quality check is kept under, as it is now (its
   * draft: a machine template is never published). Null for a machine template, an assembly
   * instruction, and a document whose machine template is gone.
   */
  holder: Template | null;
};

export function templateNotFound(): NotFoundError {
  return new NotFoundError('This template does not exist.');
}

/**
 * A machine template only holds documents: its name, model and picture are in effect as they are
 * saved. What is published is each final inspection and quality check under it.
 */
export function machineTemplateNotPublished(): BadRequestError {
  return new BadRequestError(
    'A machine template is not published: publish its final inspections and quality checks.',
  );
}

/** The revision the next publish gets: latest published + 1 (1 if never published). */
export function nextRevision(revisions: readonly number[]): number {
  return (revisions.at(-1) ?? 0) + 1;
}

type StoredDraft = { data: Template; etag: string };

function readDraft(id: string): Promise<StoredDraft | null> {
  return readJson(templates, blobNames.templateDraft(id), TemplateSchema);
}

/**
 * A draft as it is stored, with its machine template's draft when it is kept under one. A
 * document from before the split (or one under such a document) is split first.
 */
async function readWithHolder(
  id: string,
): Promise<{ stored: StoredDraft; holder: Template | null } | null> {
  // Each round splits one document at most: the one asked for, or the one it is kept under.
  for (let round = 0; round < 3; round += 1) {
    const stored = await readDraft(id);
    if (!stored) return null;
    if (isUnsplitTemplate(stored.data)) {
      await splitTemplate(id);
      continue;
    }
    const { parentId } = stored.data;
    if (!parentId) return { stored, holder: null };
    const parent = await readDraft(parentId);
    if (parent && isUnsplitTemplate(parent.data)) {
      // Moves this document under the new machine template.
      await splitTemplate(parentId);
      continue;
    }
    return { stored, holder: parent?.data.kind === 'machine' ? parent.data : null };
  }
  throw new Error(`templates/${blobNames.templateDraft(id)} could not be read after its split`);
}

/** The draft of one template, or null if there is none. */
export async function loadTemplate(id: string): Promise<StoredTemplate | null> {
  const [found, revisionsById] = await Promise.all([readWithHolder(id), listRevisions(`${id}/`)]);
  return found && withNormalisedDraft(id, found.stored, revisionsById.get(id) ?? [], found.holder);
}

/**
 * Every template that has a draft. A folder holding only revisions is an interrupted seed import
 * (the seed completes it on its next run), not an editable template, so it is left out.
 */
export async function loadAllTemplates(): Promise<StoredTemplate[]> {
  let all = await readAllDrafts();
  const unsplit = all.filter(({ stored }) => isUnsplitTemplate(stored.data));
  if (unsplit.length > 0) {
    // One at a time: each lists the container and rewrites the documents under it.
    for (const { id } of unsplit) await splitTemplate(id);
    all = await readAllDrafts();
  }
  const drafts = new Map(all.map(({ id, stored }) => [id, stored.data]));
  return all.map(({ id, stored, revisions }) => {
    const parent = stored.data.parentId ? drafts.get(stored.data.parentId) : undefined;
    return withNormalisedDraft(id, stored, revisions, parent?.kind === 'machine' ? parent : null);
  });
}

async function readAllDrafts(): Promise<
  { id: string; stored: StoredDraft; revisions: number[] }[]
> {
  const revisionsById = await listRevisions();
  const loaded = await Promise.all(
    [...revisionsById].map(async ([id, revisions]) => {
      const stored = await readDraft(id);
      return stored && { id, stored, revisions };
    }),
  );
  return loaded.filter((template) => template !== null);
}

/**
 * Published revisions read lately, by blob name. A revision never changes once published, yet
 * lists and pages read the same ones over and over (the templates list reads every template's
 * latest, a machine's page one per check, every save of a draft its published one), each a
 * download and a parse of the whole document. Kept a few minutes only, so a revision written
 * again from outside the API (the seed) or one of a deleted template is not served for long.
 */
const REVISION_KEEP_MS = 5 * 60_000;
const REVISIONS_KEPT = 60;
const revisionCache = new Map<string, { template: Template; until: number }>();

/** Empties the cache (tests, which wipe the storage between them). */
export function forgetRevisions(): void {
  revisionCache.clear();
}

/** A published revision, or null if it does not exist. */
export async function loadRevision(
  id: string,
  revision: number,
  { fresh = false }: { /** Read from storage whatever is remembered. */ fresh?: boolean } = {},
): Promise<Template | null> {
  const blobName = blobNames.templateRevision(id, revision);
  const kept = fresh ? undefined : revisionCache.get(blobName);
  // A copy each time: callers are free to change what they get.
  if (kept && kept.until > Date.now()) return structuredClone(kept.template);
  const stored = await readJson(templates, blobName, TemplateSchema);
  if (!stored) return null;
  revisionCache.delete(blobName);
  revisionCache.set(blobName, { template: stored.data, until: Date.now() + REVISION_KEEP_MS });
  // The oldest goes first: a Map keeps the order its keys were added in.
  for (const oldest of revisionCache.keys()) {
    if (revisionCache.size <= REVISIONS_KEPT) break;
    revisionCache.delete(oldest);
  }
  return structuredClone(stored.data);
}

/**
 * The number of a template's latest published revision: null when it has none, or no draft (it
 * is gone). One listing, without reading the template itself.
 */
export async function latestRevisionNumber(id: string): Promise<number | null> {
  const names = await listBlobNames(templates, `${id}/`);
  if (!names.includes(blobNames.templateDraft(id))) return null;
  let latest: number | null = null;
  for (const name of names) {
    const match = blobNames.templateRevisionPattern.exec(name.slice(id.length + 1));
    if (match) latest = Math.max(latest ?? 0, Number(match[1]));
  }
  return latest;
}

/** The machine template a final inspection or a quality check is kept under. */
export async function parentIdOf(id: string): Promise<string | undefined> {
  return (await readWithHolder(id))?.stored.data.parentId;
}

/**
 * The latest published revision, or null if the template has never been published: what a new
 * inspection, a machine's check or a machine's assembly is copied from, for its machine
 * template's model as it is now (`underHolder`).
 */
export async function loadLatestPublished(template: StoredTemplate): Promise<Template | null> {
  const latest = template.revisions.at(-1);
  if (latest === undefined) return null;
  return underHolder(template.holder, await loadListedRevision(template.id, latest));
}

/**
 * A final inspection or a quality check (its draft, or a published revision) as it is used now,
 * under its machine template. A document says what is checked; which model it is for, and the
 * picture on a final inspection's front page, are the machine template's and in effect as they
 * are saved there. So they are read from the machine template, not from what the document
 * recorded when it was saved or published (a revision from when a machine template and its final
 * inspection were one document recorded that template's picture and no parent). Anything else,
 * and a document whose machine template is gone, comes back as it is.
 */
export function underHolder(holder: Template | null, document: Template): Template {
  if (!holder || (document.kind !== 'final' && document.kind !== 'quality')) return document;
  const { coverImageId: _recorded, modelCode: _model, ...rest } = document;
  return {
    ...rest,
    parentId: holder.id,
    ...(holder.modelCode && { modelCode: holder.modelCode }),
    ...(document.kind === 'final' && holder.coverImageId && { coverImageId: holder.coverImageId }),
  };
}

/** Swedish alphabetical order (å, ä, ö after z), ignoring case; "HHV3" before "HHV10". */
const byName = new Intl.Collator('sv', { sensitivity: 'base', numeric: true });

/** GET /api/templates: one summary per template, sorted by name. */
export async function loadSummaries(): Promise<TemplateSummary[]> {
  const all = await loadAllTemplates();
  // Each machine model's quality check order, by its machine template.
  const orders = new Map(
    await Promise.all(
      all
        .filter((template) => template.draft.kind === 'machine')
        .map(async (template) => {
          const order = (await loadQualityCheckOrder(template.id))?.data.order ?? [];
          return [template.id, order] as const;
        }),
    ),
  );
  const summaries = await Promise.all(
    all.map(async (template): Promise<TemplateSummary | null> => {
      const { id, draft } = template;
      const quality = draft.kind === 'quality';
      const position =
        quality && draft.parentId ? orders.get(draft.parentId)?.indexOf(id) : undefined;
      const published = await loadLatestPublished(template).catch(unlessDeleted(id));
      if (published === DELETED) return null;
      return {
        id,
        kind: draft.kind,
        ...(draft.parentId && { parentId: draft.parentId }),
        name: draft.name,
        modelCode: draft.modelCode,
        publishedRevision: published?.revision ?? null,
        publishedName: published?.name ?? null,
        publishedModelCode: published?.modelCode ?? null,
        draftRevision: draft.revision,
        hasUnpublishedChanges: hasUnpublishedChanges(draft, published),
        itemCount: draft.sections.reduce((count, section) => count + section.items.length, 0),
        ...(draft.coverImageId && { coverImageId: draft.coverImageId }),
        // What every row shows: a checklist's sections, an instruction's tasks.
        ...(draft.kind !== 'machine' && {
          sectionTitles: draft.sections.map((section) => section.title),
        }),
        // A quality check's card: its front page, its time and its place in the order.
        ...(quality && {
          ...(draft.quality && { quality: draft.quality }),
          totalHours: totalHours(draft.sections),
          ...(position !== undefined && position >= 0 && { position }),
        }),
        // An assembly instruction's card: the estimated time of its steps.
        ...(draft.kind === 'assembly' && { totalMinutes: totalMinutes(draft.sections) }),
        updatedAt: draft.updatedAt,
        updatedBy: draft.updatedBy,
      };
    }),
  );
  return summaries
    .filter((summary) => summary !== null)
    .sort((a, b) => byName.compare(a.name, b.name) || a.id.localeCompare(b.id));
}

/** The draft, its revision history and its ETag, or null if there is no draft. */
export async function loadDetail(
  id: string,
): Promise<{ detail: TemplateDetail; etag: string } | null> {
  const template = await loadTemplate(id);
  if (!template) return null;
  const published = await Promise.all(
    template.revisions.map((n) => loadListedRevision(id, n)),
  ).catch(unlessDeleted(id));
  if (published === DELETED) return null;
  const request = await loadPublishRequest(id);
  const latest = published.at(-1);
  const detail: TemplateDetail = {
    draft: template.draft,
    revisions: published.map(revisionInfo).reverse(),
    hasUnpublishedChanges: hasUnpublishedChanges(
      template.draft,
      latest ? underHolder(template.holder, latest) : null,
    ),
    ...(request && { publishRequest: request.data }),
  };
  return { detail, etag: template.etag };
}

/**
 * The other machine template that is for `modelCode`, if any (one template per model, brief §1).
 * The documents under a machine template share its model and don't count.
 */
export async function findTemplateForModel(
  modelCode: string,
  exceptId?: string,
): Promise<StoredTemplate | undefined> {
  return (await loadAllTemplates()).find(
    (template) =>
      template.draft.kind === 'machine' &&
      template.draft.modelCode === modelCode &&
      template.id !== exceptId,
  );
}

// ---------------------------------------------------------------------------------------------
// The order of a machine model's quality checks
// ---------------------------------------------------------------------------------------------

/** The order of the quality checks under machine template `parentId`, if one was set. */
export async function loadQualityCheckOrder(
  parentId: string,
): Promise<{ data: { order: string[] }; etag: string } | null> {
  return readJson(
    CONTAINERS.config,
    blobNames.qualityCheckOrder(parentId),
    QualityCheckOrderSchema,
  );
}

export async function writeQualityCheckOrder(
  parentId: string,
  order: readonly string[],
  conditions: WriteConditions,
): Promise<string> {
  return writeJson(CONTAINERS.config, blobNames.qualityCheckOrder(parentId), { order }, conditions);
}

/** Deletes a machine model's quality check order (its machine template was deleted). */
export async function deleteQualityCheckOrder(parentId: string): Promise<void> {
  await ensureStorage();
  await containerClient(CONTAINERS.config)
    .getBlobClient(blobNames.qualityCheckOrder(parentId))
    .deleteIfExists();
}

/** The quality checks under the machine template `parentId`. */
export async function loadQualityChecks(parentId: string): Promise<StoredTemplate[]> {
  return (await loadDocumentsUnder(parentId)).filter(
    (template) => template.draft.kind === 'quality',
  );
}

/** The final inspections and quality checks under the machine template `parentId`. */
export async function loadDocumentsUnder(parentId: string): Promise<StoredTemplate[]> {
  return (await loadAllTemplates()).filter((template) => template.draft.parentId === parentId);
}

/**
 * Ids used more than once: among the sections, or among all rows of the template (inspection
 * results and KPIs are keyed by row id, so a row id must be unique across sections too).
 */
export function duplicateIds(sections: readonly Section[]): string[] {
  const duplicates = new Set<string>();
  for (const ids of [
    sections.map((section) => section.id),
    sections.flatMap((section) => section.items.map((item) => item.id)),
  ]) {
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) duplicates.add(id);
      seen.add(id);
    }
  }
  return [...duplicates];
}

/** A history line. A revision's updatedAt/updatedBy say when and by whom it was published. */
function revisionInfo(revision: Template): TemplateRevisionInfo {
  return {
    revision: revision.revision,
    publishedAt: revision.updatedAt,
    publishedBy: revision.updatedBy,
    ...(revision.requestedBy && { requestedBy: revision.requestedBy }),
    changeNote: revision.changeNote,
  };
}

/** Template ids under `prefix` with their published revision numbers, ascending. */
export async function listRevisions(prefix?: string): Promise<Map<string, number[]>> {
  const revisionsById = new Map<string, number[]>();
  for (const name of await listBlobNames(templates, prefix)) {
    const [id, file, ...rest] = name.split('/');
    if (!id || file === undefined || rest.length > 0) continue; // not a template blob
    const revisions = revisionsById.get(id) ?? [];
    revisionsById.set(id, revisions);
    const match = blobNames.templateRevisionPattern.exec(file);
    if (match) revisions.push(Number(match[1]));
  }
  for (const revisions of revisionsById.values()) revisions.sort((a, b) => a - b);
  return revisionsById;
}

/** A listed revision that was gone by the time it was read. */
class RevisionVanishedError extends Error {
  override name = 'RevisionVanishedError';
}

/**
 * A revision the listing just showed. Only deleting the whole template removes revisions, and it
 * deletes the draft first; so a miss with the draft still there is a server error.
 */
async function loadListedRevision(id: string, revision: number): Promise<Template> {
  const loaded = await loadRevision(id, revision);
  if (!loaded) {
    throw new RevisionVanishedError(
      `templates/${blobNames.templateRevision(id, revision)} vanished`,
    );
  }
  return loaded;
}

const DELETED = Symbol('deleted');

/** For `.catch`: a revision that vanished because the template was deleted meanwhile. */
function unlessDeleted(id: string) {
  return async (error: unknown): Promise<typeof DELETED> => {
    if (error instanceof RevisionVanishedError) {
      const draft = await readJson(templates, blobNames.templateDraft(id), TemplateSchema);
      if (!draft) return DELETED;
    }
    throw error;
  };
}

/**
 * Deletes a template: its draft, only while it is still version `ifMatch` (412 otherwise), and
 * then every published revision. The draft goes first, so the template is gone for everyone at
 * once (a folder without a draft is never listed). Images stay: inspections share the cover and
 * the guide images through their snapshots. Inspections and their deviation rows keep their own
 * copies. A revision that can't be deleted is logged and left behind, unlisted: the template is
 * already gone, and a retry would find nothing to delete.
 */
export async function deleteTemplate(
  id: string,
  ifMatch: string,
  context: InvocationContext,
): Promise<void> {
  await ensureStorage();
  const container = containerClient(templates);
  const blob = container.getBlobClient(blobNames.templateDraft(id));
  await blob.delete({ conditions: { ifMatch } }).catch(async (error: unknown) => {
    if (isRestError(error) && error.statusCode === 412) {
      // Storage may answer the condition with 412 when the blob is gone, too: another admin
      // deleted it first, which is a 404 to the caller, not a conflict.
      throw (await blob.exists()) ? new PreconditionFailedError() : templateNotFound();
    }
    if (isRestError(error) && error.statusCode === 404) throw templateNotFound();
    throw error;
  });
  // Its revisions are no longer to be served from memory.
  for (const kept of revisionCache.keys()) {
    if (kept.startsWith(`${id}/`)) revisionCache.delete(kept);
  }
  // Listed again: a publish may have added a revision since the caller read the template.
  const names = await listBlobNames(templates, `${id}/`);
  const results = await Promise.allSettled(
    names.map((name) => container.getBlobClient(name).deleteIfExists()),
  );
  results.forEach((result, index) => {
    if (result.status === 'rejected') {
      context.warn(`Deleted template ${id}; templates/${names[index]} was left`, result.reason);
    }
  });
}

/**
 * Deletes a final inspection or a quality check whose machine template was just deleted: its
 * draft first, then its revisions, without a condition (the admin confirmed deleting the machine
 * template with what it holds). Failures are logged and left behind: an orphaned document is
 * listed under no machine template.
 */
export async function deleteDocumentUnder(id: string, context: InvocationContext): Promise<void> {
  const container = containerClient(templates);
  try {
    await container.getBlobClient(blobNames.templateDraft(id)).deleteIfExists();
    for (const kept of revisionCache.keys()) {
      if (kept.startsWith(`${id}/`)) revisionCache.delete(kept);
    }
    const names = await listBlobNames(templates, `${id}/`);
    await Promise.all(names.map((name) => container.getBlobClient(name).deleteIfExists()));
  } catch (error) {
    context.warn(`Deleting document ${id} with its machine template failed`, error);
  }
}

/**
 * Every section and row id any template uses, in its draft or in any published revision
 * (inspections and KPIs know rows by these ids, so an imported template must not reuse one).
 * `except` leaves one template out: a checklist imported into it may keep the ids it has there.
 */
export async function usedChecklistIds(except?: string): Promise<Set<string>> {
  const revisionsById = await listRevisions();
  const documents = await Promise.all(
    [...revisionsById]
      .filter(([id]) => id !== except)
      .flatMap(([id, revisions]) => [
        readJson(templates, blobNames.templateDraft(id), TemplateSchema).then(
          (stored) => stored?.data ?? null,
        ),
        ...revisions.map((revision) => loadRevision(id, revision)),
      ]),
  );
  return new Set(
    documents.flatMap((template) => (template ? checklistIds(template.sections) : [])),
  );
}

/** The ids of these images that are stored here (`images/{id}.jpg`). */
export async function storedImages(imageIds: readonly string[]): Promise<Set<string>> {
  await ensureStorage();
  const images = containerClient(CONTAINERS.images);
  const stored = await Promise.all(
    imageIds.map(async (imageId) =>
      (await images.getBlobClient(blobNames.image(imageId)).exists()) ? imageId : null,
    ),
  );
  return new Set(stored.filter((imageId) => imageId !== null));
}

/** The server owns revision numbers: whatever the stored draft says, it is the next one. */
function withNormalisedDraft(
  id: string,
  stored: { data: Template; etag: string },
  revisions: number[],
  holder: Template | null,
): StoredTemplate {
  const draft: Template = { ...stored.data, status: 'draft', revision: nextRevision(revisions) };
  return { id, draft: underHolder(holder, draft), etag: stored.etag, revisions, holder };
}
