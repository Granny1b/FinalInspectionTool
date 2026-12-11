/**
 * Templates (brief §5.2, §8): list, create, import and delete templates, read and save a
 * template's draft. Publishing and published revisions are in template-revisions.ts. A quality
 * check is a template too (`kind: 'quality'`, under its machine template):
 * the same routes create, import, save and delete it. So is an assembly instruction
 * (`kind: 'assembly'`, for a machine model, which may have several).
 *
 *   GET    /api/templates         inspector    TemplateSummary[]
 *   POST   /api/templates         contributor  CreateTemplateRequest | CreateQualityCheckRequest |
 *                                              CreateAssemblyRequest → 201 TemplateDetail + ETag
 *   POST   /api/templates/import  contributor  ImportTemplateRequest | ImportQualityCheckRequest |
 *                                              ImportAssemblyRequest
 *                                              → 201 ImportTemplateResponse + ETag;
 *                                              ImportFinalInspectionRequest (into a machine
 *                                              template that exists) → 200, the same
 *   GET    /api/templates/{id}    contributor  TemplateDetail + ETag
 *   PUT    /api/templates/{id}    contributor  If-Match, TemplateDraftInput
 *                                              → SaveTemplateResponse + ETag
 *   DELETE /api/templates/{id}    admin        If-Match → 204 (a machine template's
 *                                              quality checks go with it)
 *   GET    /api/templates/{id}/quality-check-order  inspector  QualityCheckOrder (+ ETag once set)
 *   PUT    /api/templates/{id}/quality-check-order  admin      If-Match (If-None-Match: * the
 *                                                              first time), QualityCheckOrder
 *
 * Contributors write the documents: quality checks, assembly instructions and a machine
 * template's final inspection, all as drafts that an admin publishes. What is in effect without
 * being published stays the admins': a machine template itself (making one, its name, model and
 * picture), a new machine model, the order of quality checks, and deleting.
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
  type ImportAssemblyRequest,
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
  deleteQualityCheck,
  deleteQualityCheckOrder,
  deleteTemplate as deleteStoredTemplate,
  duplicateIds,
  findTemplateForModel,
  loadAllTemplates,
  loadDetail,
  loadLatestPublished,
  loadQualityCheckOrder,
  loadQualityChecks,
  loadSummaries,
  loadTemplate,
  nextRevision,
  storedImages,
  templateNotFound,
  usedChecklistIds,
  writeQualityCheckOrder,
} from '../lib/templates';

export const listTemplates = endpoint({ role: 'inspector' }, async () =>
  json(200, await loadSummaries()),
);

export const createTemplate = endpoint({ role: 'contributor' }, async (req, _context, user) => {
  const body = await readJsonBody(req, CreateAnyTemplateRequestSchema);
  checkMayCreate(body, user);
  let created: { draft: Template; etag: string };
  if (body.kind === 'assembly') {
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
      modelCode: machine.draft.modelCode,
      ...withQuality(newQualityFront(body)),
      // The editor starts from an empty state with "+ Add section".
      sections: [],
      updatedBy: user.email,
    });
  } else {
    const { name, modelCode, newModel } = body;
    await prepareModel(modelCode, newModel, user.email);
    created = await writeNewDraft({
      kind: 'final',
      name,
      modelCode,
      // The editor starts from an empty state with "+ Add section".
      sections: [],
      updatedBy: user.email,
    });
  }
  const { draft, etag } = created;
  const detail: TemplateDetail = { draft, revisions: [], hasUnpublishedChanges: true };
  return json(201, detail, etagHeader(etag));
});

/**
 * A new draft from a template file. Its section and row ids are kept when no template uses any
 * of them (re-importing an exported template keeps its checkpoints' history in Insights);
 * otherwise every section and row gets a new one. Images this installation doesn't have are left
 * out, and the answer says how many.
 */
export const importTemplate = endpoint({ role: 'contributor' }, async (req, _context, user) => {
  const body = await readJsonBody(req, ImportAnyTemplateRequestSchema);
  // A final inspection's checklist is a draft a contributor writes: no machine template is made.
  if ('templateId' in body) return importFinalInspection(body, user.email);
  checkMayCreate(body, user);
  if (body.kind === 'assembly') return importAssembly(body, user.email);
  if (body.kind === 'quality') return importQualityCheck(body, user.email);
  const { name, modelCode, newModel, file } = body;
  const { coverImageId, sections } = file.template;
  checkIds(sections);

  const [used, stored] = await Promise.all([
    usedChecklistIds(),
    storedImages(templateImageIds(file.template)),
  ]);
  const idsFree = checklistIds(sections).every((id) => !used.has(id));
  const { template: checklist, dropped } = withAvailableImages(
    { coverImageId, sections: idsFree ? sections : withNewIds(sections) },
    stored,
  );

  // Last, so a refused import never adds a machine model.
  await prepareModel(modelCode, newModel, user.email);
  const { draft, etag } = await writeNewDraft({
    kind: 'final',
    name,
    modelCode,
    ...(checklist.coverImageId && { coverImageId: checklist.coverImageId }),
    sections: checklist.sections,
    updatedBy: user.email,
  });
  const imported: ImportTemplateResponse = {
    draft,
    revisions: [],
    hasUnpublishedChanges: true,
    droppedImages: dropped,
  };
  return json(201, imported, etagHeader(etag));
});

/**
 * A template file's checklist as the draft of a machine template's final inspection, in place of
 * the draft's own. Only the checklist is taken: the name, the model and the picture stay the
 * machine template's. Its ids are kept when no other template uses any of them, so a file
 * exported from this final inspection keeps its checkpoints' history in Insights; otherwise every
 * section and row gets a new one. A final inspection that is there already (published, or a
 * checklist begun) is replaced only when the request says so, and what is published stays in use
 * until the new draft is.
 */
async function importFinalInspection(body: ImportFinalInspectionRequest, by: string) {
  const { templateId, replace, file } = body;
  const { sections } = file.template;
  checkIds(sections);
  const current = await loadTemplate(templateId);
  if (!current) throw templateNotFound();
  if (current.draft.kind !== 'final') {
    throw new BadRequestError('A final inspection is imported on a machine template.');
  }
  if (!replace && (current.revisions.length > 0 || current.draft.sections.length > 0)) {
    throw new ConflictError(
      'This machine template already has a final inspection. Reload the page to see it.',
    );
  }

  const [used, stored] = await Promise.all([
    usedChecklistIds(templateId),
    storedImages(templateImageIds({ sections })),
  ]);
  const idsFree = checklistIds(sections).every((id) => !used.has(id));
  const { template: checklist, dropped } = withAvailableImages(
    { sections: idsFree ? sections : withNewIds(sections) },
    stored,
  );
  const draft = TemplateSchema.parse({
    ...current.draft,
    sections: checklist.sections,
    status: 'draft',
    revision: nextRevision(current.revisions),
    updatedAt: new Date().toISOString(),
    updatedBy: by,
  });
  // Over the draft that was read: a save in between is a 412, not a checklist lost unseen.
  await writeJson(CONTAINERS.templates, blobNames.templateDraft(templateId), draft, {
    ifMatch: current.etag,
  });
  const found = await loadDetail(templateId);
  if (!found) throw templateNotFound();
  const imported: ImportTemplateResponse = { ...found.detail, droppedImages: dropped };
  return json(200, imported, etagHeader(found.etag));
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
    modelCode: machine.draft.modelCode,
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
 * A new assembly instruction draft from an assembly instruction file, for the model and under the
 * name the admin chose. A file's tasks and steps have no ids: each gets a new one. Pictures this
 * installation doesn't have are left out, as for a template.
 */
async function importAssembly(body: ImportAssemblyRequest, by: string) {
  const { name, modelCode, newModel, file } = body;
  const sections = assemblyFileSections(file);
  const stored = await storedImages(templateImageIds({ sections }));
  const { template: checklist, dropped } = withAvailableImages({ sections }, stored);
  // Last, so a refused import never adds a machine model.
  await prepareAssemblyModel(modelCode, newModel, by);
  const { draft, etag } = await writeNewDraft({
    kind: 'assembly',
    name,
    modelCode,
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
  const { kind, parentId } = current.draft;
  // A machine template's name, model and picture are in effect as they are saved, without a
  // publish: an admin's to change. Its checklist is a draft like any other.
  if (
    kind === 'final' &&
    !hasRole(user.roles, 'admin') &&
    (input.name !== current.draft.name ||
      input.modelCode !== current.draft.modelCode ||
      input.coverImageId !== current.draft.coverImageId)
  ) {
    throw new ForbiddenError(
      'Only an admin can change a machine template’s name, model or picture.',
    );
  }
  // An unchanged model is not re-checked: a model removed from the settings later must not make
  // its template unsaveable. A quality check keeps its machine's model.
  if (kind === 'final' && input.modelCode !== current.draft.modelCode) {
    await checkModel(input.modelCode, id);
  }

  const { quality, ...content } = input;
  const draft: Template = {
    id,
    kind,
    ...(kind === 'quality'
      ? {
          ...content,
          ...(parentId && { parentId }),
          modelCode: current.draft.modelCode,
          // Its name follows its front page; a front page left out stays as it was.
          ...withQuality(quality ?? current.draft.quality ?? newQualityFront(EMPTY_FRONT)),
        }
      : kind === 'assembly'
        ? // An assembly instruction keeps the model it was written for.
          { ...content, modelCode: current.draft.modelCode }
        : // A machine template has no front page of a quality check.
          content),
    status: 'draft',
    revision: nextRevision(current.revisions),
    updatedAt: new Date().toISOString(),
    updatedBy: user.email,
  };
  const [etag, published] = await Promise.all([
    writeJson(CONTAINERS.templates, blobNames.templateDraft(id), draft, { ifMatch }),
    loadLatestPublished(current),
  ]);
  const saved: SaveTemplateResponse = {
    draft,
    hasUnpublishedChanges: hasUnpublishedChanges(draft, published),
  };
  return json(200, saved, etagHeader(etag));
});

/**
 * Deletes the draft and every published revision (admins); If-Match is the draft they look at,
 * so nobody's newer save is deleted unseen. A machine template's quality checks go with
 * it, after it (best effort: the machine's template is already gone). Inspections, their
 * deviation rows and all images stay.
 */
export const deleteTemplate = endpoint({ role: 'admin' }, async (req, context) => {
  const id = idParam(req);
  const ifMatch = requireIfMatch(req);
  const current = await loadTemplate(id);
  if (!current) throw templateNotFound();
  // As for saves: an outdated page sees the conflict, before anything is deleted.
  if (current.etag !== ifMatch) throw new PreconditionFailedError();
  await deleteStoredTemplate(id, ifMatch, context);
  if (current.draft.kind === 'final') {
    const checks = await loadQualityChecks(id).catch((error: unknown) => {
      context.warn(`Deleted template ${id}; listing its quality checks failed`, error);
      return [];
    });
    await Promise.all(checks.map((check) => deleteQualityCheck(check.id, context)));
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
  if (!template || template.draft.kind !== 'final') throw templateNotFound();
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
  if (!template || template.draft.kind !== 'final') throw templateNotFound();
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
 * What a contributor may make is a document under a machine template: a quality check or an
 * assembly instruction for a model the settings already have. A machine template, and a machine
 * model added along with a document, are in effect at once: an admin's to make.
 */
function checkMayCreate(
  body: { kind?: 'final' | 'quality' | 'assembly' | undefined; newModel?: unknown },
  user: User,
): void {
  if (hasRole(user.roles, 'admin')) return;
  if (body.kind !== 'quality' && body.kind !== 'assembly') {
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
 * The machine a quality check belongs to: its machine template. 404 when it doesn't
 * exist, 400 when the id is a quality check's.
 */
async function loadMachine(parentId: string) {
  const machine = await loadTemplate(parentId);
  if (!machine) {
    throw new NotFoundError('The machine template of this quality check does not exist.');
  }
  if (machine.draft.kind !== 'final') {
    throw new BadRequestError(
      'A quality check belongs to a machine template, not to another quality check.',
    );
  }
  return machine;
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
  // in any case, as for the settings' codes. Quality checks have their machine's code.
  const other = (await loadAllTemplates()).find(
    (template) =>
      template.draft.kind === 'final' &&
      template.draft.modelCode.toLowerCase() === modelCode.toLowerCase(),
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
