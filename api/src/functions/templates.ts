/**
 * Templates (brief §5.2, §8): list, create, import and delete templates, read and save a
 * template's draft. Publishing and published revisions are in template-revisions.ts.
 *
 * A machine template (`kind: 'machine'`) holds a machine model's documents: its final inspections
 * (`kind: 'final'`) and quality checks (`kind: 'quality'`), each a template of its own under it
 * (`parentId`), and the model's assembly instructions (`kind: 'assembly'`, for the model). The
 * same routes create, import, save and delete all of them.
 *
 * A general card ("CMM", "Pre-assembly") is a machine template without a model: its quality
 * checks and its assembly instructions are under it (`parentId`), it has no final inspections,
 * and there may be any number of them.
 *
 *   GET    /api/templates         inspector    TemplateSummary[]
 *   POST   /api/templates         contributor  CreateTemplateRequest | CreateFinalInspectionRequest |
 *                                              CreateQualityCheckRequest | CreateAssemblyRequest
 *                                              → 201 TemplateDetail + ETag
 *   POST   /api/templates/import  contributor  ImportTemplateRequest | ImportFinalInspectionRequest |
 *                                              ImportQualityCheckRequest | ImportAssemblyRequest
 *                                              → 201 ImportTemplateResponse + ETag
 *   GET    /api/templates/{id}    contributor  TemplateDetail + ETag
 *   PUT    /api/templates/{id}    contributor  If-Match, TemplateDraftInput
 *                                              → SaveTemplateResponse + ETag
 *   DELETE /api/templates/{id}    admin        If-Match → 204 (a machine template's final
 *                                              inspections and quality checks go with it)
 *   GET    /api/templates/{id}/quality-check-order  inspector  QualityCheckOrder (+ ETag once set)
 *   PUT    /api/templates/{id}/quality-check-order  admin      If-Match (If-None-Match: * the
 *                                                              first time), QualityCheckOrder
 *
 * Contributors write the documents: final inspections, quality checks and assembly instructions,
 * all as drafts that an admin publishes. What is in effect without being published stays the
 * admins': a machine template itself (making one, its name, model and picture), a new machine
 * model, the order of quality checks, and deleting.
 */
import { app, type HttpRequest } from '@azure/functions';
import {
  assemblyFileSections,
  blobNames,
  checklistIds,
  CONTAINERS,
  CreateAnyTemplateRequestSchema,
  hasRole,
  hasUnpublishedChanges,
  ImportAnyTemplateRequestSchema,
  MAX_NAME,
  newId,
  newModelConflict,
  newQualityFront,
  QualityCheckOrderSchema,
  qualityCheckTitle,
  TemplateDraftInputSchema,
  templateImageIds,
  TemplateSchema,
  withAvailableImages,
  withNewIds,
  isGeneral,
  type ImportAssemblyRequest,
  type ImportGeneralAssemblyRequest,
  type ImportFinalInspectionRequest,
  type ImportQualityCheckRequest,
  type ImportTemplateResponse,
  type MachineModel,
  type QualityCheckOrder,
  type QualityFront,
  type SaveTemplateResponse,
  type Section,
  type Template,
  type TemplateDetail,
  type TemplateDraftInput,
  type TemplateExport,
  type TemplateKind,
} from '@modig/shared';
import type { User } from '../lib/auth';
import {
  BadRequestError,
  ConflictError,
  endpoint,
  etagHeader,
  ForbiddenError,
  idParam,
  json,
  NotFoundError,
  PreconditionFailedError,
  readJsonBody,
  requireIfMatch,
} from '../lib/http';
import { loadSettings, updateSettings } from '../lib/settings';
import { writeJson } from '../lib/storage';
import {
  deleteDocumentUnder,
  deleteQualityCheckOrder,
  deleteTemplate as deleteStoredTemplate,
  duplicateIds,
  findTemplateForModel,
  loadAllTemplates,
  loadLatestPublished,
  loadQualityCheckOrder,
  loadDetail,
  loadDocumentsUnder,
  loadQualityChecks,
  loadSummaries,
  loadTemplate,
  nextRevision,
  storedImages,
  underHolder,
  templateNotFound,
  usedChecklistIds,
  type StoredTemplate,
  writeQualityCheckOrder,
} from '../lib/templates';

export const listTemplates = endpoint({ role: 'inspector' }, async () =>
  json(200, await loadSummaries()),
);

export const createTemplate = endpoint({ role: 'contributor' }, async (req, _context, user) => {
  const body = await readJsonBody(req, CreateAnyTemplateRequestSchema);
  checkMayCreate(body, user);
  let created: { draft: Template; etag: string };
  if (body.kind === 'assembly' && 'parentId' in body) {
    const card = await loadGeneralCard(body.parentId);
    created = await writeNewDraft({
      kind: 'assembly',
      parentId: card.id,
      name: body.name,
      sections: [],
      updatedBy: user.email,
    });
  } else if (body.kind === 'assembly') {
    const { name, modelCode, newModel } = body;
    await prepareAssemblyModel(modelCode, newModel, user.email);
    created = await writeNewDraft({
      kind: 'assembly',
      name,
      modelCode,
      // The editor starts from an empty state with "+ Add task".
      sections: [],
      updatedBy: user.email,
    });
  } else if (body.kind === 'quality') {
    const machine = await loadMachine(body.parentId);
    created = await writeNewDraft({
      kind: 'quality',
      parentId: machine.id,
      ...modelOf(machine.draft),
      ...withQuality(newQualityFront(body)),
      // The editor starts from an empty state with "+ Add section".
      sections: [],
      updatedBy: user.email,
    });
  } else if (body.kind === 'final') {
    const machine = await loadModelMachine(body.parentId);
    created = await writeNewDraft({
      kind: 'final',
      parentId: machine.id,
      name: body.name,
      modelCode: machine.draft.modelCode,
      // The editor starts from an empty state with "+ Add section".
      sections: [],
      updatedBy: user.email,
    });
    created.draft = underHolder(machine.draft, created.draft);
  } else if ('general' in body) {
    // A general card adds no machine model, and any number may have the same name as another.
    created = await writeNewDraft({
      kind: 'machine',
      name: body.name,
      sections: [],
      updatedBy: user.email,
    });
  } else {
    const { name, modelCode, newModel } = body;
    await prepareModel(modelCode, newModel, user.email);
    // A machine template holds documents and has none of its own.
    created = await writeNewDraft({
      kind: 'machine',
      name,
      modelCode,
      sections: [],
      updatedBy: user.email,
    });
  }
  const { draft, etag } = created;
  const detail: TemplateDetail = {
    draft,
    revisions: [],
    hasUnpublishedChanges: hasUnpublishedChanges(draft, null),
  };
  return json(201, detail, etagHeader(etag));
});

/**
 * A new machine template from a template file, with the file's checklist as its first final
 * inspection (a draft, named after the template: "Final inspection – RigiMill MG") and the file's
 * picture as the template's. See `importedChecklist` for the ids and the images.
 */
export const importTemplate = endpoint({ role: 'contributor' }, async (req, _context, user) => {
  const body = await readJsonBody(req, ImportAnyTemplateRequestSchema);
  checkMayCreate(body, user);
  if (body.kind === 'assembly') return importAssembly(body, user.email);
  if (body.kind === 'quality') return importQualityCheck(body, user.email);
  if (body.kind === 'final') return importFinalInspection(body, user.email);
  const { name, modelCode, newModel, file } = body;
  const { checklist, dropped } = await importedChecklist(file.template);

  // Last, so a refused import never adds a machine model.
  await prepareModel(modelCode, newModel, user.email);
  const { draft, etag } = await writeNewDraft({
    kind: 'machine',
    name,
    modelCode,
    ...(checklist.coverImageId && { coverImageId: checklist.coverImageId }),
    sections: [],
    updatedBy: user.email,
  });
  const inspection = await writeNewDraft({
    kind: 'final',
    parentId: draft.id,
    name,
    modelCode,
    sections: checklist.sections,
    updatedBy: user.email,
  });
  const imported: ImportTemplateResponse = {
    draft,
    revisions: [],
    hasUnpublishedChanges: false,
    droppedImages: dropped,
    finalInspectionId: inspection.draft.id,
  };
  return json(201, imported, etagHeader(etag));
});

/**
 * A new final inspection draft from a template file, under the machine template it is imported
 * on and with the name chosen there: another one beside those the template has. Only the file's
 * checklist is taken; the model and the picture are the machine template's.
 */
async function importFinalInspection(body: ImportFinalInspectionRequest, by: string) {
  const { parentId, name, file } = body;
  // The file's picture is not taken, so it is not looked for (or counted as left out) either.
  const { coverImageId: _picture, ...template } = file.template;
  const [machine, { checklist, dropped }] = await Promise.all([
    loadModelMachine(parentId),
    importedChecklist(template),
  ]);
  const { draft, etag } = await writeNewDraft({
    kind: 'final',
    parentId: machine.id,
    name,
    modelCode: machine.draft.modelCode,
    sections: checklist.sections,
    updatedBy: by,
  });
  const imported: ImportTemplateResponse = {
    draft: underHolder(machine.draft, draft),
    revisions: [],
    hasUnpublishedChanges: true,
    droppedImages: dropped,
  };
  return json(201, imported, etagHeader(etag));
}

/**
 * A template file's checklist and picture as they are stored here. Its section and row ids are
 * kept when no template uses any of them (re-importing an exported final inspection keeps its
 * checkpoints' history in Insights); otherwise every section and row gets a new one. Images this
 * installation doesn't have are left out, and `dropped` says how many.
 */
async function importedChecklist(
  template: Pick<TemplateExport['template'], 'coverImageId' | 'sections'>,
) {
  const { coverImageId, sections } = template;
  checkIds(sections);
  const [used, stored] = await Promise.all([
    usedChecklistIds(),
    storedImages(templateImageIds(template)),
  ]);
  const idsFree = checklistIds(sections).every((id) => !used.has(id));
  const { template: checklist, dropped } = withAvailableImages(
    { coverImageId, sections: idsFree ? sections : withNewIds(sections) },
    stored,
  );
  return { checklist, dropped };
}

/**
 * A new quality check draft from a quality check file, under the machine it is imported on, with
 * the name the admin chose and the rest of the file's front page. Every section
 * and row gets a new id (a quality check's rows have no history yet), and images this
 * installation doesn't have are left out, as for a template.
 */
async function importQualityCheck(body: ImportQualityCheckRequest, by: string) {
  const { parentId, name, file } = body;
  const { quality, sections } = file.qualityCheck;
  const [machine, stored] = await Promise.all([
    loadMachine(parentId),
    storedImages(templateImageIds({ sections })),
  ]);
  const { template: checklist, dropped } = withAvailableImages(
    { sections: withNewIds(sections) },
    stored,
  );
  const { draft, etag } = await writeNewDraft({
    kind: 'quality',
    parentId: machine.id,
    ...modelOf(machine.draft),
    ...withQuality({ ...quality, name }),
    sections: checklist.sections,
    updatedBy: by,
  });
  const imported: ImportTemplateResponse = {
    draft,
    revisions: [],
    hasUnpublishedChanges: true,
    droppedImages: dropped,
  };
  return json(201, imported, etagHeader(etag));
}

/**
 * A new assembly instruction draft from an assembly instruction file, for the model (or the
 * general card) and under the name the admin chose. A file's tasks and steps have no ids: each
 * gets a new one. Pictures this installation doesn't have are left out, as for a template.
 */
async function importAssembly(
  body: ImportAssemblyRequest | ImportGeneralAssemblyRequest,
  by: string,
) {
  const { name, file } = body;
  const sections = assemblyFileSections(file);
  if ('parentId' in body) await loadGeneralCard(body.parentId);
  const stored = await storedImages(templateImageIds({ sections }));
  const { template: checklist, dropped } = withAvailableImages({ sections }, stored);
  // Last, so a refused import never adds a machine model.
  if (!('parentId' in body)) await prepareAssemblyModel(body.modelCode, body.newModel, by);
  const { draft, etag } = await writeNewDraft({
    kind: 'assembly',
    ...('parentId' in body ? { parentId: body.parentId } : { modelCode: body.modelCode }),
    name,
    sections: checklist.sections,
    updatedBy: by,
  });
  const imported: ImportTemplateResponse = {
    draft,
    revisions: [],
    hasUnpublishedChanges: true,
    droppedImages: dropped,
  };
  return json(201, imported, etagHeader(etag));
}

export const getTemplate = endpoint({ role: 'contributor' }, async (req) => {
  const found = await loadDetail(idParam(req));
  if (!found) throw templateNotFound();
  return json(200, found.detail, etagHeader(found.etag));
});

/** Autosave of the draft. Only the editable fields come from the client; the rest is ours. */
export const saveTemplate = endpoint({ role: 'contributor' }, async (req, _context, user) => {
  const id = idParam(req);
  const ifMatch = requireIfMatch(req);
  const input = await readJsonBody(req, TemplateDraftInputSchema);
  checkIds(input.sections);

  const current = await loadTemplate(id);
  if (!current) throw templateNotFound();
  // Checked here as well as by the write, so a stale editor gets the 412, not a model error.
  if (current.etag !== ifMatch) throw new PreconditionFailedError();
  const { kind, modelCode } = current.draft;
  // Parsed, as a new draft is: what is stored is then what can be read back. A draft is written
  // as given and read through the schema, so one the schema refuses would be stored and then
  // fail every read, of this document and of every list that holds it.
  const draft: Template = TemplateSchema.parse({
    id,
    kind,
    ...documentContent(current, input, hasRole(user.roles, 'admin')),
    status: 'draft',
    revision: nextRevision(current.revisions),
    updatedAt: new Date().toISOString(),
    updatedBy: user.email,
  });
  if (kind === 'machine' && draft.modelCode && draft.modelCode !== modelCode) {
    // An unchanged model is not re-checked: a model removed from the settings later must not
    // make its template unsaveable.
    await checkModel(draft.modelCode, id);
  }
  const [etag, published] = await Promise.all([
    writeJson(CONTAINERS.templates, blobNames.templateDraft(id), draft, { ifMatch }),
    loadLatestPublished(current),
  ]);
  // Answered as it is read: under its machine template.
  const shown = underHolder(current.holder, draft);
  const saved: SaveTemplateResponse = {
    draft: shown,
    hasUnpublishedChanges: hasUnpublishedChanges(shown, published),
  };
  return json(200, saved, etagHeader(etag));
});

/**
 * What a save stores of the editor's input, by the kind of document.
 *
 * A machine template is its name, model and picture, in effect as they are saved, without a
 * publish: an admin's to change. It has no checklist. A final inspection is its name and
 * checklist and a quality check its front page and checklist, drafts like any other; both keep
 * the machine template they are under and are for its model. An assembly instruction keeps the
 * model it was written for, or its general card. A general card stays one: it never gets a model,
 * and a machine template never loses its own.
 */
function documentContent(
  current: StoredTemplate,
  input: TemplateDraftInput,
  admin: boolean,
): Pick<Template, 'name' | 'sections'> & Partial<Template> {
  const { kind, parentId, modelCode } = current.draft;
  const { name, sections } = input;
  // A quality check's name is its front page's behind a prefix, so the field has room for that
  // (MAX_TITLE). A name typed as it is has MAX_NAME: a final inspection's gets a prefix too.
  if (kind !== 'quality' && name.length > MAX_NAME) {
    throw new BadRequestError(`A name can be at most ${MAX_NAME} characters.`);
  }
  switch (kind) {
    case 'machine': {
      if (!admin) throw new ForbiddenError('Only an admin can change a machine template.');
      if (sections.length > 0) {
        throw new BadRequestError(
          'A machine template has no checklist of its own: its final inspections have.',
        );
      }
      if (modelCode && !input.modelCode) {
        throw new BadRequestError('A machine template needs a machine model.');
      }
      return {
        name,
        ...(modelCode && { modelCode: input.modelCode }),
        ...(input.coverImageId && { coverImageId: input.coverImageId }),
        sections: [],
      };
    }
    case 'final':
      return { ...(parentId && { parentId }), name, ...(modelCode && { modelCode }), sections };
    case 'quality':
      return {
        ...(parentId && { parentId }),
        // Its name follows its front page; a front page left out stays as it was.
        ...withQuality(input.quality ?? current.draft.quality ?? newQualityFront(EMPTY_FRONT)),
        ...(modelCode && { modelCode }),
        sections,
      };
    case 'assembly':
      return { ...(parentId && { parentId }), name, ...(modelCode && { modelCode }), sections };
  }
}

/**
 * Deletes the draft and every published revision (admins); If-Match is the draft they look at,
 * so nobody's newer save is deleted unseen. A final inspection, a quality check or an assembly
 * instruction is deleted on its own. A machine template's final inspections and quality checks
 * go with it, after it (best effort: the machine template is already gone); the model's assembly
 * instructions stay, as they are the model's. A general card's assembly instructions are its own,
 * and go with it too. Inspections, checks and assemblies of machines,
 * their deviation rows and all images stay: they are copies.
 */
export const deleteTemplate = endpoint({ role: 'admin' }, async (req, context) => {
  const id = idParam(req);
  const ifMatch = requireIfMatch(req);
  const current = await loadTemplate(id);
  if (!current) throw templateNotFound();
  // As for saves: an outdated page sees the conflict, before anything is deleted.
  if (current.etag !== ifMatch) throw new PreconditionFailedError();
  await deleteStoredTemplate(id, ifMatch, context);
  if (current.draft.kind === 'machine') {
    // A machine template's final inspections and quality checks; a general card's quality checks
    // and assembly instructions.
    const documents = await loadDocumentsUnder(id).catch((error: unknown) => {
      context.warn(`Deleted machine template ${id}; listing its documents failed`, error);
      return [];
    });
    await Promise.all(documents.map((document) => deleteDocumentUnder(document.id, context)));
    await deleteQualityCheckOrder(id).catch((error: unknown) => {
      context.warn(`Deleted template ${id}; deleting its quality check order failed`, error);
    });
  }
  return { status: 204 };
});

/**
 * The order of a machine model's quality checks (`id` is its machine template), as its
 * Quality checks tab shows them. Without one set, they are by title: an empty order.
 */
export const getQualityCheckOrder = endpoint({ role: 'inspector' }, async (req) => {
  const id = idParam(req);
  const template = await loadTemplate(id);
  if (!template || template.draft.kind !== 'machine') throw templateNotFound();
  const stored = await loadQualityCheckOrder(id);
  const body: QualityCheckOrder = { order: stored?.data.order ?? [] };
  return json(200, body, stored ? etagHeader(stored.etag) : undefined);
});

/**
 * A new order (admins), dragged on the Quality checks tab: every quality check of the machine
 * model once, nothing else (400 otherwise; a quality check added or deleted meanwhile makes the
 * page's list outdated, so it reloads). Saved over the version the page read (412 otherwise), or
 * as the first one (If-None-Match: *).
 */
export const saveQualityCheckOrder = endpoint({ role: 'admin' }, async (req) => {
  const id = idParam(req);
  const condition = orderCondition(req);
  const { order } = await readJsonBody(req, QualityCheckOrderSchema);
  const template = await loadTemplate(id);
  if (!template || template.draft.kind !== 'machine') throw templateNotFound();
  const checks = new Set((await loadQualityChecks(id)).map((check) => check.id));
  if (order.length !== checks.size || new Set(order).size !== order.length) {
    throw new BadRequestError('The order must have each of the machine’s quality checks once.');
  }
  if (order.some((checkId) => !checks.has(checkId))) {
    throw new BadRequestError('The order must have each of the machine’s quality checks once.');
  }
  try {
    const etag = await writeQualityCheckOrder(id, order, condition);
    const body: QualityCheckOrder = { order };
    return json(200, body, etagHeader(etag));
  } catch (error) {
    // Another admin saved the first order in between: the same conflict as a changed ETag.
    if (error instanceof ConflictError) throw new PreconditionFailedError();
    throw error;
  }
});

/** If-Match with the version read, or If-None-Match: * when there was none to read. */
function orderCondition(req: HttpRequest): { ifMatch: string } | { ifNoneMatch: '*' } {
  const ifNoneMatch = req.headers.get('if-none-match')?.trim();
  if (!ifNoneMatch) return { ifMatch: requireIfMatch(req) };
  if (req.headers.has('if-match')) {
    throw new BadRequestError('Send either If-Match or If-None-Match, not both.');
  }
  if (ifNoneMatch !== '*') {
    throw new BadRequestError('If-None-Match must be "*": it is only for saving the first order.');
  }
  return { ifNoneMatch: '*' };
}

/**
 * What a contributor may make is a document: a final inspection or a quality check under a
 * machine template, or an assembly instruction for a model the settings already have. A machine
 * template, and a machine model added along with a document, are in effect at once: an admin's
 * to make.
 */
function checkMayCreate(body: { kind?: TemplateKind | undefined; newModel?: unknown }, user: User) {
  if (hasRole(user.roles, 'admin')) return;
  if (body.kind === undefined || body.kind === 'machine') {
    throw new ForbiddenError('Only an admin can make a machine template.');
  }
  if (body.newModel) throw new ForbiddenError('Only an admin can add a machine model.');
}

/** A quality check's front page with the title that follows from it ("Quality check – Pre start up"). */
function withQuality(quality: QualityFront): { name: string; quality: QualityFront } {
  return { name: qualityCheckTitle(quality), quality };
}

const EMPTY_FRONT = { name: '' };

/**
 * The machine template a new final inspection or quality check is made under. 404 when it doesn't
 * exist, 400 when the id is another kind of document's.
 */
async function loadMachine(parentId: string) {
  const machine = await loadTemplate(parentId);
  if (!machine) throw new NotFoundError('The machine template does not exist.');
  if (machine.draft.kind !== 'machine') {
    throw new BadRequestError(
      'Final inspections and quality checks are kept under a machine template, not under ' +
        'another document.',
    );
  }
  return machine;
}

/** As `loadMachine`, for a final inspection: a general card has none (400). */
async function loadModelMachine(parentId: string) {
  const machine = await loadMachine(parentId);
  if (isGeneral(machine.draft)) {
    throw new BadRequestError('A general card has no final inspections.');
  }
  return machine;
}

/** The general card a new assembly instruction of its own is made for (404, or 400 if not one). */
async function loadGeneralCard(parentId: string) {
  const card = await loadTemplate(parentId);
  if (!card || card.draft.kind !== 'machine') {
    throw new NotFoundError('The general card does not exist.');
  }
  if (!isGeneral(card.draft)) {
    throw new BadRequestError(
      'A machine model’s assembly instructions are for its model, not under its template.',
    );
  }
  return card;
}

/** The model of a document made under `holder`: none under a general card. */
function modelOf(holder: Template): Pick<Template, 'modelCode'> {
  return holder.modelCode ? { modelCode: holder.modelCode } : {};
}

/** Ids must be unique: among sections, and among all rows (results and KPIs key on row ids). */
function checkIds(sections: readonly Section[]): void {
  const duplicates = duplicateIds(sections);
  if (duplicates.length > 0) {
    throw new BadRequestError(`Each section and row needs its own id: ${duplicates.join(', ')}.`);
  }
}

/** Writes a new template's draft (revision 1, never published) and returns it with its ETag. */
async function writeNewDraft(
  content: Omit<Template, 'id' | 'revision' | 'status' | 'updatedAt'>,
): Promise<{ draft: Template; etag: string }> {
  // Parsed, so the stored draft and the answer have the keys in schema order, as reads do.
  const draft = TemplateSchema.parse({
    ...content,
    id: newId(),
    revision: 1,
    status: 'draft',
    updatedAt: new Date().toISOString(),
  });
  const etag = await writeJson(CONTAINERS.templates, blobNames.templateDraft(draft.id), draft, {
    ifNoneMatch: '*',
  });
  return { draft, etag };
}

/** The model a new template gets: one from the settings, or `newModel`, added to them first. */
async function prepareModel(
  modelCode: string,
  newModel: MachineModel | undefined,
  by: string,
): Promise<void> {
  if (!newModel) return checkModel(modelCode);
  // A template may already use the code without the settings having it (a model removed since);
  // in any case, as for the settings' codes. The documents under it share its code.
  const other = (await loadAllTemplates()).find(
    (template) =>
      template.draft.kind === 'machine' &&
      template.draft.modelCode?.toLowerCase() === modelCode.toLowerCase(),
  );
  if (other) {
    throw new ConflictError(
      `"${other.draft.name}" already uses the model code ${other.draft.modelCode}.`,
    );
  }
  // Checked inside the conditional write, so an admin adding the same model meanwhile is a 409
  // here rather than a second template for their model.
  await updateSettings((settings) => {
    const conflict = newModelConflict(settings.machineModels, newModel);
    if (conflict) throw new ConflictError(conflict.message);
    return { ...settings, machineModels: [...settings.machineModels, newModel] };
  }, by);
}

/**
 * The model of a new assembly instruction: one of the settings', or `newModel`, added to them
 * first (409 when its code or name is taken). A model may have any number of instructions, with
 * or without a machine template.
 */
async function prepareAssemblyModel(
  modelCode: string,
  newModel: MachineModel | undefined,
  by: string,
): Promise<void> {
  if (!newModel) {
    const settings = await loadSettings();
    if (!settings?.machineModels.some((model) => model.code === modelCode)) {
      throw new BadRequestError(`Unknown machine model "${modelCode}".`);
    }
    return;
  }
  await updateSettings((settings) => {
    const conflict = newModelConflict(settings.machineModels, newModel);
    if (conflict) throw new ConflictError(conflict.message);
    return { ...settings, machineModels: [...settings.machineModels, newModel] };
  }, by);
}

/**
 * A template's model must be one of the settings' machine models, and no other template may use
 * it (brief §1: one template per model). Two admins creating a template for the same model at
 * the same instant could both pass; with a handful of admins that is accepted.
 */
async function checkModel(modelCode: string, templateId?: string): Promise<void> {
  const [settings, other] = await Promise.all([
    loadSettings(),
    findTemplateForModel(modelCode, templateId),
  ]);
  const model = settings?.machineModels.find((candidate) => candidate.code === modelCode);
  if (!model) throw new BadRequestError(`Unknown machine model "${modelCode}".`);
  if (other) {
    throw new ConflictError(
      `"${other.draft.name}" is already the template for ${model.name}: ` +
        'there is one template per machine model.',
    );
  }
}

// One function per route; the methods share it (keeps the registration count low).
app.http('templates', {
  methods: ['GET', 'POST'],
  authLevel: 'anonymous',
  route: 'templates',
  handler: (req, context) => (req.method === 'POST' ? createTemplate : listTemplates)(req, context),
});

app.http('templateImport', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'templates/import',
  handler: importTemplate,
});

app.http('templateQualityCheckOrder', {
  methods: ['GET', 'PUT'],
  authLevel: 'anonymous',
  route: 'templates/{id}/quality-check-order',
  handler: (req, context) =>
    (req.method === 'PUT' ? saveQualityCheckOrder : getQualityCheckOrder)(req, context),
});

app.http('template', {
  methods: ['GET', 'PUT', 'DELETE'],
  authLevel: 'anonymous',
  route: 'templates/{id}',
  handler: (req, context) =>
    (req.method === 'PUT' ? saveTemplate : req.method === 'DELETE' ? deleteTemplate : getTemplate)(
      req,
      context,
    ),
});
