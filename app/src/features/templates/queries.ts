/**
 * Server state for templates (brief §8), all through apiFetch and the shared schemas.
 * Query keys live here so invalidation after create/save/publish is in one place.
 */
import {
  ImportTemplateResponseSchema,
  PublishIssueSchema,
  SaveTemplateResponseSchema,
  TemplateDetailSchema,
  TemplateListSchema,
  TemplateSchema,
  GENERAL_LABEL,
  isGeneral,
  isInstructionOf,
  type CreateAssemblyRequest,
  type CreateFinalInspectionRequest,
  type CreateGeneralAssemblyRequest,
  type CreateGeneralTemplateRequest,
  type CreateQualityCheckRequest,
  type CreateTemplateRequest,
  type ImportAssemblyRequest,
  type ImportGeneralAssemblyRequest,
  type ImportFinalInspectionRequest,
  type ImportQualityCheckRequest,
  type ImportTemplateRequest,
  type MachineModel,
  type PublishIssue,
  type TemplateDetail,
  type TemplateDraftInput,
  type TemplateSummary,
} from '@modig/shared';
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { z } from 'zod';
import { apiFetch, ApiRequestError, type ApiResponse } from '../../lib/api';
import { modelName } from '../../lib/useSettings';

export const templateKeys = {
  list: ['templates', 'list'] as const,
  detail: (id: string) => ['templates', 'detail', id] as const,
  revision: (id: string, revision: number) => ['templates', 'revision', id, revision] as const,
};

const templatePath = (id: string) => `/api/templates/${encodeURIComponent(id)}`;

/** A revision number from an address: as the API wants it, a positive integer without leading zeros. */
export function parseRevision(param: string | null | undefined): number | null {
  return param && /^[1-9]\d{0,8}$/.test(param) ? Number(param) : null;
}

/**
 * Saves and publishes give up after this long, so a request that hangs becomes a failure that is
 * retried or shown (SWA's gateway itself gives up at 45 s).
 */
const WRITE_TIMEOUT_MS = 30_000;

/** A template's draft with the ETag every save and publish must send back. */
export type LoadedTemplate = { detail: TemplateDetail; etag: string };

function withEtag<T>({ data, etag }: ApiResponse<T>): { data: T; etag: string } {
  // The API sends one with every draft; without it no save could ever succeed.
  if (!etag) {
    throw new ApiRequestError(500, {
      error: 'internal',
      message: 'The server did not say which version of the template this is.',
    });
  }
  return { data, etag };
}

/**
 * Every template: the machine templates, and the final inspections, quality checks and assembly
 * instructions kept under them.
 */
export function useTemplates() {
  return useQuery({
    queryKey: templateKeys.list,
    queryFn: async ({ signal }) =>
      (await apiFetch('/api/templates', { schema: TemplateListSchema, signal })).data,
  });
}

/**
 * The machine templates of a list: one per machine model, each the holder of its documents, and
 * the general cards ("CMM", "Pre-assembly"), each the holder of its own.
 */
export function machineTemplates(list: readonly TemplateSummary[]): TemplateSummary[] {
  return list.filter((template) => template.kind === 'machine');
}

/** The machine templates of machine models, without the general cards. */
export function modelTemplates(list: readonly TemplateSummary[]): TemplateSummary[] {
  return machineTemplates(list).filter((template) => !isGeneral(template));
}

/** The general cards of a list. */
export function generalCards(list: readonly TemplateSummary[]): TemplateSummary[] {
  return machineTemplates(list).filter(isGeneral);
}

/** The final inspections kept under machine template `parentId`, by name. */
export function finalInspectionsOf(
  list: readonly TemplateSummary[],
  parentId: string,
): TemplateSummary[] {
  return list.filter((template) => template.kind === 'final' && template.parentId === parentId);
}

/**
 * Of those, the ones an inspector works from: the published ones. A draft never published is the
 * business of those who write it.
 */
export function publishedOnly(list: readonly TemplateSummary[]): TemplateSummary[] {
  return list.filter((template) => template.publishedRevision !== null);
}

/** The quality checks kept under machine template `parentId`. */
export function qualityChecksOf(
  list: readonly TemplateSummary[],
  parentId: string,
): TemplateSummary[] {
  return list.filter((template) => template.kind === 'quality' && template.parentId === parentId);
}

/** The assembly instructions of a list, of every machine model. */
export function assemblyInstructions(list: readonly TemplateSummary[]): TemplateSummary[] {
  return list.filter((template) => template.kind === 'assembly');
}

/** An assembly instruction to read: its latest published revision, for everyone. */
export function assemblyHref(id: string): string {
  return `/assembly/${id}`;
}

/** A machine's assembly instructions to read: where the Instructions page's machines lead. */
export function assemblyModelHref(modelCode: string): string {
  return `/assembly/models/${encodeURIComponent(modelCode)}`;
}

/** A general card's assembly instructions to read. */
export function assemblyGeneralHref(cardId: string): string {
  return `/assembly/general/${cardId}`;
}

/** A machine template's landing page: its model, name and picture, and what it holds. */
export function templateOverviewHref(templateId: string): string {
  return `/templates/${templateId}/overview`;
}

/** A machine template's Final inspections tab. */
export function finalInspectionsHref(parentId: string): string {
  return `/templates/${parentId}/final-inspections`;
}

/**
 * A final inspection under its machine template: its editor for those who write, its latest
 * published revision for everyone else.
 */
export function finalInspectionHref(parentId: string, id: string): string {
  return `${finalInspectionsHref(parentId)}/${id}`;
}

/**
 * The address a document had when a machine template and its final inspection were one, and
 * where anything is found by its id alone: the page there sends on to where the document is now
 * (`templateHref`).
 */
export function templateLookupHref(id: string): string {
  return `/templates/${id}`;
}

/** A machine template's Assembly tab: the model's assembly instructions, where they are written. */
export function templateAssemblyHref(templateId: string): string {
  return `/templates/${templateId}/assembly`;
}

/** An assembly instruction's editor, under its model's machine template (admins). */
export function assemblyEditorHref(templateId: string, instructionId: string): string {
  return `${templateAssemblyHref(templateId)}/${instructionId}`;
}

/**
 * The machine template of a model: the holder with the model, the name and the picture, under
 * which its assembly instructions, quality checks and final inspections are kept.
 */
export function machineTemplateOf(
  list: readonly TemplateSummary[],
  modelCode: string,
): TemplateSummary | undefined {
  return list.find((template) => template.kind === 'machine' && template.modelCode === modelCode);
}

/**
 * The assembly instructions kept under a machine template (its model's) or a general card (its
 * own).
 */
export function assemblyInstructionsOf(
  list: readonly TemplateSummary[],
  holder: Pick<TemplateSummary, 'id' | 'modelCode'>,
): TemplateSummary[] {
  return list.filter((template) => isInstructionOf(holder, template));
}

/**
 * The machine template or general card an assembly instruction is kept under: its model's, or
 * its card. None when its model has no machine template yet.
 */
export function instructionHolder(
  list: readonly TemplateSummary[],
  instruction: Pick<TemplateSummary, 'modelCode' | 'parentId'>,
): TemplateSummary | undefined {
  if (instruction.modelCode !== undefined) return machineTemplateOf(list, instruction.modelCode);
  return list.find(
    (template) => template.kind === 'machine' && template.id === instruction.parentId,
  );
}

/**
 * Where an assembly instruction is edited: under its model's machine template (or its general
 * card), or null when the model has none yet (it is set up on the Templates page first).
 */
export function assemblyEditHref(
  list: readonly TemplateSummary[],
  instruction: Pick<TemplateSummary, 'id' | 'modelCode' | 'parentId'>,
): string | null {
  const parent = instructionHolder(list, instruction);
  return parent ? assemblyEditorHref(parent.id, instruction.id) : null;
}

/**
 * Where a template is opened: a machine template's landing page; a final inspection or a quality
 * check under its machine template; an assembly instruction. A document whose machine template
 * is unknown is looked up by its id.
 */
export function templateHref(template: Pick<TemplateSummary, 'id' | 'kind' | 'parentId'>): string {
  switch (template.kind) {
    case 'assembly':
      return assemblyHref(template.id);
    case 'machine':
      return templateOverviewHref(template.id);
    case 'quality':
      return template.parentId
        ? qualityCheckHref(template.parentId, template.id)
        : templateLookupHref(template.id);
    case 'final':
      return template.parentId
        ? finalInspectionHref(template.parentId, template.id)
        : templateLookupHref(template.id);
  }
}

/**
 * The machine template a tab's address is for. Addresses made when a machine template and its
 * final inspection were one name that final inspection (it kept the id): its machine template is
 * the one meant. Null for anything else that is not a machine template.
 */
export function machineTemplateFor(
  list: readonly TemplateSummary[],
  id: string,
): { template: TemplateSummary; redirected: boolean } | null {
  const found = list.find((template) => template.id === id);
  if (found?.kind === 'machine') return { template: found, redirected: false };
  const parent =
    found?.kind === 'final' && found.parentId
      ? list.find((template) => template.id === found.parentId && template.kind === 'machine')
      : undefined;
  return parent ? { template: parent, redirected: true } : null;
}

/** A machine's Quality checks tab. */
export function qualityChecksHref(parentId: string): string {
  return `/templates/${parentId}/quality-checks`;
}

/** A quality check's editor (or, for inspectors, its latest revision). */
export function qualityCheckHref(parentId: string, id: string): string {
  return `${qualityChecksHref(parentId)}/${id}`;
}

/** The draft with its ETag, revision history and publish state (admins). */
export async function fetchTemplate(id: string, signal?: AbortSignal): Promise<LoadedTemplate> {
  const { data, etag } = withEtag(
    await apiFetch(templatePath(id), { schema: TemplateDetailSchema, signal }),
  );
  return { detail: data, etag };
}

/** The draft for the editor (admins). */
export function useTemplateDetail(id: string) {
  return useQuery({
    queryKey: templateKeys.detail(id),
    queryFn: ({ signal }) => fetchTemplate(id, signal),
    // The editor copies the draft into its own state when it opens. A cached copy would carry an
    // ETag the editor's own autosaves have since replaced, so every visit loads afresh. Not
    // keeping it (gcTime 0) is not enough for that: the copy Create and Import put in the cache
    // is kept all the same. So every mount asks again, and the editor opens only on that answer
    // (useLoadedAfresh).
    gcTime: 0,
    refetchOnMount: 'always',
  });
}

/** A published revision; immutable, so it never goes stale. Idle while `revision` is null. */
export function useTemplateRevision(id: string, revision: number | null) {
  return useQuery({
    queryKey: templateKeys.revision(id, revision ?? 0),
    queryFn:
      revision === null
        ? skipToken
        : async ({ signal }) =>
            (
              await apiFetch(`${templatePath(id)}/revisions/${revision}`, {
                schema: TemplateSchema,
                signal,
              })
            ).data,
    staleTime: Infinity,
  });
}

/** A new machine template, or a final inspection, a quality check or an assembly instruction under one. */
export function useCreateTemplate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (
      request:
        | CreateTemplateRequest
        | CreateGeneralTemplateRequest
        | CreateFinalInspectionRequest
        | CreateQualityCheckRequest
        | CreateAssemblyRequest
        | CreateGeneralAssemblyRequest,
    ): Promise<LoadedTemplate> => {
      const { data, etag } = withEtag(
        await apiFetch('/api/templates', {
          method: 'POST',
          body: request,
          schema: TemplateDetailSchema,
        }),
      );
      return { detail: data, etag };
    },
    onSuccess: (created, request) => opened(queryClient, created, request),
  });
}

/**
 * The editor opens straight from a create's or an import's answer instead of loading it again.
 * A new machine model went into the settings with it.
 */
function opened(queryClient: QueryClient, created: LoadedTemplate, request: object) {
  queryClient.setQueryData(templateKeys.detail(created.detail.draft.id), created);
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: templateKeys.list }),
    'newModel' in request && request.newModel
      ? queryClient.invalidateQueries({ queryKey: SETTINGS_KEY })
      : null,
  ]);
}

/** useSettings' key (lib/useSettings.ts): a prefix, so it matches however that query is keyed. */
const SETTINGS_KEY = ['settings'];

/**
 * A new draft from a file: a machine template with the file's checklist as its first final
 * inspection, or a final inspection, a quality check or an assembly instruction under a machine
 * template that exists. Resolves to the draft, the number of images left out and, for a new
 * machine template, its first final inspection's id.
 */
export function useImportTemplate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (
      request:
        | ImportTemplateRequest
        | ImportFinalInspectionRequest
        | ImportQualityCheckRequest
        | ImportAssemblyRequest
        | ImportGeneralAssemblyRequest,
    ): Promise<{
      loaded: LoadedTemplate;
      droppedImages: number;
      finalInspectionId: string | undefined;
    }> => {
      const { data, etag } = withEtag(
        await apiFetch('/api/templates/import', {
          method: 'POST',
          body: request,
          schema: ImportTemplateResponseSchema,
        }),
      );
      const { droppedImages, finalInspectionId, ...detail } = data;
      return { loaded: { detail, etag }, droppedImages, finalInspectionId };
    },
    onSuccess: ({ loaded }, request) => opened(queryClient, loaded, request),
  });
}

/**
 * Deletes a template (admins), if its draft is still the version the editor holds: `ifMatch`
 * resolves to that ETag (after saving what is unsaved). Already deleted by someone else counts as
 * done.
 */
export function useDeleteTemplate(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (ifMatch: () => Promise<string>) => {
      const etag = await ifMatch();
      await apiFetch(templatePath(id), {
        method: 'DELETE',
        ifMatch: etag,
        signal: AbortSignal.timeout(WRITE_TIMEOUT_MS),
      }).catch((error: unknown) => {
        if (!(error instanceof ApiRequestError && error.status === 404)) throw error;
      });
    },
    // The editor's own query is left alone: it is dropped once the editor has gone (gcTime 0).
    // Removed now, it would refetch the deleted template under the open editor.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: templateKeys.list }),
  });
}

/** PUT of the draft (autosave). Resolves to the saved draft and its new ETag. */
export async function saveDraft(id: string, input: TemplateDraftInput, ifMatch: string) {
  return withEtag(
    await apiFetch(templatePath(id), {
      method: 'PUT',
      body: input,
      ifMatch,
      schema: SaveTemplateResponseSchema,
      signal: AbortSignal.timeout(WRITE_TIMEOUT_MS),
    }),
  );
}

/** Publishes the draft the user is looking at (`ifMatch`). */
export async function publishDraft(id: string, ifMatch: string, changeNote: string) {
  const note = changeNote.trim();
  return withEtag(
    await apiFetch(`${templatePath(id)}/publish`, {
      method: 'POST',
      body: note ? { changeNote: note } : {},
      ifMatch,
      schema: TemplateDetailSchema,
      signal: AbortSignal.timeout(WRITE_TIMEOUT_MS),
    }),
  );
}

const PublishIssuesSchema = z.array(PublishIssueSchema);

/** The publish problems a 400 from …/publish carries in `details`, if that's what it is. */
export function publishIssuesOf(error: unknown): PublishIssue[] | null {
  if (!(error instanceof ApiRequestError) || error.status !== 400) return null;
  const parsed = PublishIssuesSchema.safeParse(error.details);
  return parsed.success && parsed.data.length > 0 ? parsed.data : null;
}

/**
 * What a document's machine is called on its pages and printouts: its model's name; for a general
 * card's document, the card's name ("CMM").
 */
export function documentModelLabel(
  list: readonly TemplateSummary[],
  models: readonly MachineModel[] | undefined,
  document: { modelCode?: string | undefined; parentId?: string | undefined },
): string {
  if (document.modelCode !== undefined) return modelName(models, document.modelCode);
  const card = document.parentId
    ? list.find((template) => template.id === document.parentId)
    : undefined;
  return card?.name.trim() || GENERAL_LABEL;
}
