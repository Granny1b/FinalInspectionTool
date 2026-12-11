/**
 * Turns a parsed workbook into the documents the app stores (brief §3, §4). Pure; every
 * document is validated with the shared schema so nothing malformed ever reaches storage.
 */
import {
  DEFAULT_DEVIATION_CATEGORIES,
  DEFAULT_RESPONSIBLES,
  DEFAULT_COMPANY_NAME,
  SettingsSchema,
  TemplateSchema,
  type Settings,
  type Template,
} from '@modig/shared';
import type { ParsedWorkbook } from './parse-workbook';

/** The checklist sheet (Slutkontroll_RM_MG) is the RigiMill MG checklist. */
export const TEMPLATE_MODEL_CODE = 'RMMG';
export const SEED_USER = 'seed';

export type TemplateDocuments = {
  /** The model's machine template: the holder its final inspection is kept under. */
  machine: Template;
  published: Template;
  draft: Template;
};

/**
 * The model gets a machine template (the holder of its documents: a name and a model, nothing to
 * publish) and, under it, the imported checklist as a final inspection: published revision N (N
 * from the workbook's "Rev: N") plus a draft carrying N + 1, as every draft does (brief §4). Both
 * share section and item ids: item ids are stable across revisions.
 */
export function buildTemplateDocuments(
  parsed: ParsedWorkbook,
  options: { machineTemplateId: string; templateId: string; sourceFile: string; now: string },
): TemplateDocuments {
  const model = parsed.models.find((m) => m.code === TEMPLATE_MODEL_CODE);
  if (!model) {
    throw new Error(
      `Machine model ${TEMPLATE_MODEL_CODE} is missing from the workbook's model list`,
    );
  }
  // Named after the model, as New template names one: the final inspection is then titled
  // "Final inspection – RigiMill MG".
  const published = TemplateSchema.parse({
    id: options.templateId,
    kind: 'final',
    parentId: options.machineTemplateId,
    name: model.name,
    modelCode: model.code,
    revision: parsed.publishedRevision,
    status: 'published',
    sections: parsed.sections,
    changeNote: `Imported from ${options.sourceFile}`,
    updatedAt: options.now,
    updatedBy: `${SEED_USER} (${options.sourceFile})`,
  } satisfies Template);

  const draft = draftOf(published);
  return {
    machine: machineTemplateOf(draft, options.machineTemplateId, model.name),
    published,
    draft,
  };
}

/**
 * The machine template a final inspection is kept under: its model and a name, no checklist. It
 * is a draft that is never published.
 */
export function machineTemplateOf(
  finalInspection: Template,
  id: string,
  name: string = finalInspection.name,
): Template {
  return TemplateSchema.parse({
    id,
    kind: 'machine',
    name,
    modelCode: finalInspection.modelCode,
    revision: 1,
    status: 'draft',
    sections: [],
    updatedAt: finalInspection.updatedAt,
    updatedBy: finalInspection.updatedBy,
  } satisfies Template);
}

/**
 * The draft that follows a published revision: the same content, `status: draft` and revision
 * N + 1. The change note describes the published revision, not the next one being drafted.
 */
export function draftOf(published: Template): Template {
  const { changeNote: _changeNote, ...content } = published;
  return TemplateSchema.parse({
    ...content,
    status: 'draft',
    revision: published.revision + 1,
  } satisfies Template);
}

export function buildSettings(parsed: ParsedWorkbook, now: string): Settings {
  return SettingsSchema.parse({
    machineModels: parsed.models,
    defaultLocation: parsed.defaultLocation,
    companyName: DEFAULT_COMPANY_NAME,
    responsibles: [...DEFAULT_RESPONSIBLES],
    deviationCategories: [...DEFAULT_DEVIATION_CATEGORIES],
    showAssembly: true,
    updatedAt: now,
    updatedBy: SEED_USER,
  } satisfies Settings);
}
