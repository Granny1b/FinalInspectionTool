/**
 * Change requests (shared/src/changeRequests.ts): a step of an assembly instruction, or a row of
 * a quality check being done, flagged as wrong by whoever reads it, for those who write them
 * (contributors and admins) to fix.
 *
 *   POST /api/change-requests           inspector    CreateChangeRequest → 201 ChangeRequest
 *   GET  /api/change-requests           contributor  ChangeRequest[] (open first)
 *   GET  /api/change-requests/summary   contributor  ChangeRequestSummary (how many are open)
 *   POST /api/change-requests/{id}      contributor  UpdateChangeRequest → ChangeRequest
 *   DELETE /api/change-requests/{id}    admin        → 204
 */
import { app } from '@azure/functions';
import {
  blobNames,
  ChangeRequestSchema,
  compareChangeRequests,
  CONTAINERS,
  CreateChangeRequestSchema,
  newId,
  rowRef,
  stepRef,
  UpdateChangeRequestSchema,
  type ChangeRequest,
  type ChangeRequestSummary,
  type FlagRow,
  type FlagStep,
  type Section,
} from '@modig/shared';
import { BadRequestError, endpoint, idParam, json, NotFoundError, readJsonBody } from '../lib/http';
import { loadInspection } from '../lib/inspections';
import { loadMachineAssemblies } from '../lib/machineAssemblies';
import { loadMachine } from '../lib/machines';
import { containerClient, ensureStorage, listBlobNames, readJson, writeJson } from '../lib/storage';
import { loadLatestPublished, loadTemplate } from '../lib/templates';

const { config } = CONTAINERS;

function requestNotFound(): NotFoundError {
  return new NotFoundError('This change request does not exist.');
}

async function loadAll(): Promise<ChangeRequest[]> {
  const names = await listBlobNames(config, blobNames.changeRequestPrefix);
  const loaded = await Promise.all(
    names.map((name) => readJson(config, name, ChangeRequestSchema)),
  );
  return loaded.flatMap((stored) => (stored ? [stored.data] : []));
}

/** What was read when it was flagged: the document as it stood there, and where that was. */
type Read = Pick<
  ChangeRequest,
  | 'kind'
  | 'templateId'
  | 'templateName'
  | 'modelCode'
  | 'templateRevision'
  | 'machineRef'
  | 'machineName'
  | 'inspectionId'
  | 'inspectionNumber'
> & { sections: readonly Section[] };

/**
 * The task and the step with this id among these sections, with the step's number: "3.12" in an
 * assembly instruction, a quality check's row "3.c".
 */
function findStep(sections: readonly Section[], itemId: string, kind: ChangeRequest['kind']) {
  for (const [taskIndex, section] of sections.entries()) {
    const stepIndex = section.items.findIndex((item) => item.id === itemId);
    const item = section.items[stepIndex];
    if (item) {
      const ref = kind === 'quality' ? rowRef(taskIndex, stepIndex) : stepRef(taskIndex, stepIndex);
      return { taskTitle: section.title, stepRef: ref, item };
    }
  }
  return null;
}

/**
 * A step of an assembly instruction as it was read: the machine's copy of the instruction when it
 * is flagged on a machine, else the instruction's latest published revision.
 */
async function readInstruction(body: FlagStep): Promise<Read | null> {
  const template = await loadTemplate(body.templateId);
  if (!template || template.draft.kind !== 'assembly') {
    throw new NotFoundError('This assembly instruction does not exist.');
  }
  const { modelCode } = template.draft;
  const kind = 'assembly';
  if (body.machineId) {
    const stored = await loadMachine(body.machineId);
    const copy = (await loadMachineAssemblies(body.machineId)).find(
      (assembly) => assembly.templateId === body.templateId,
    );
    if (!stored || !copy) throw new NotFoundError('This machine does not have that instruction.');
    return {
      kind,
      templateId: body.templateId,
      templateName: copy.name,
      modelCode,
      templateRevision: copy.templateRevision,
      machineRef: stored.data.id,
      machineName: stored.data.machineName,
      sections: copy.sections,
    };
  }
  const published = await loadLatestPublished(template);
  return (
    published && {
      kind,
      templateId: body.templateId,
      templateName: published.name,
      modelCode,
      templateRevision: published.revision,
      sections: published.sections,
    }
  );
}

/**
 * A row of a quality check as it was read: the check's own checklist (a machine's check is the
 * machine's copy), with the quality check it was made from, the machine and the check's number.
 */
async function readQualityCheck(body: FlagRow): Promise<Read> {
  const stored = await loadInspection(body.inspectionId);
  if (!stored || stored.data.kind !== 'quality') {
    throw new NotFoundError('This quality check does not exist.');
  }
  const { id, number, templateId, templateRevision, templateSnapshot, front, machineRef } =
    stored.data;
  return {
    kind: 'quality',
    templateId,
    templateName: templateSnapshot.name,
    modelCode: front.modelCode,
    templateRevision,
    ...(machineRef && { machineRef }),
    ...(front.machineName && { machineName: front.machineName }),
    inspectionId: id,
    // A machine's check that is not started yet has no number.
    ...(number && { inspectionNumber: number }),
    sections: templateSnapshot.sections,
  };
}

/** Flags a step of an assembly instruction or a row of a quality check, as it was read. */
export const createChangeRequest = endpoint({ role: 'inspector' }, async (req, _context, user) => {
  const body = await readJsonBody(req, CreateChangeRequestSchema);
  const read = 'inspectionId' in body ? await readQualityCheck(body) : await readInstruction(body);
  const step = read && findStep(read.sections, body.itemId, read.kind);
  if (!read || !step) {
    throw new BadRequestError(
      'inspectionId' in body
        ? 'This row is not in the quality check any more. Reload the page.'
        : 'This step is not in the instruction any more. Reload the page.',
    );
  }
  const { sections: _sections, ...where } = read;
  const request: ChangeRequest = {
    id: newId(),
    ...where,
    itemId: body.itemId,
    taskTitle: step.taskTitle,
    stepRef: step.stepRef,
    stepText: step.item.text,
    message: body.message,
    createdAt: new Date().toISOString(),
    createdBy: user.email,
    status: 'open',
  };
  await writeJson(config, blobNames.changeRequest(request.id), request, { ifNoneMatch: '*' });
  return json(201, request);
});

export const listChangeRequests = endpoint({ role: 'contributor' }, async () =>
  json(200, (await loadAll()).sort(compareChangeRequests)),
);

export const changeRequestSummary = endpoint({ role: 'contributor' }, async () => {
  const summary: ChangeRequestSummary = {
    open: (await loadAll()).filter((request) => request.status === 'open').length,
  };
  return json(200, summary);
});

/** Marks a request fixed, with who and when (and what was done), or opens it again. */
export const updateChangeRequest = endpoint(
  { role: 'contributor' },
  async (req, _context, user) => {
    const id = idParam(req);
    const { status, resolution } = await readJsonBody(req, UpdateChangeRequestSchema);
    const stored = await readJson(config, blobNames.changeRequest(id), ChangeRequestSchema);
    if (!stored) throw requestNotFound();
    const { fixedAt: _at, fixedBy: _by, resolution: _note, ...rest } = stored.data;
    const updated: ChangeRequest =
      status === 'fixed'
        ? {
            ...rest,
            status,
            fixedAt: new Date().toISOString(),
            fixedBy: user.email,
            ...(resolution && { resolution }),
          }
        : { ...rest, status };
    await writeJson(config, blobNames.changeRequest(id), updated, { ifMatch: stored.etag });
    return json(200, updated);
  },
);

export const deleteChangeRequest = endpoint({ role: 'admin' }, async (req) => {
  const id = idParam(req);
  await ensureStorage();
  const deleted = await containerClient(config)
    .getBlobClient(blobNames.changeRequest(id))
    .deleteIfExists();
  if (!deleted.succeeded) throw requestNotFound();
  return { status: 204 };
});

// One function for the collection and one for a request; their methods share them.
app.http('changeRequests', {
  methods: ['GET', 'POST'],
  authLevel: 'anonymous',
  route: 'change-requests',
  handler: (req, context) =>
    (req.method === 'POST' ? createChangeRequest : listChangeRequests)(req, context),
});

app.http('changeRequest', {
  methods: ['GET', 'POST', 'DELETE'],
  authLevel: 'anonymous',
  route: 'change-requests/{id}',
  handler: (req, context) => {
    // "summary" is no id: the open count for the sidebar.
    if (req.params.id === 'summary') {
      return req.method === 'GET' ? changeRequestSummary(req, context) : { status: 405 };
    }
    if (req.method === 'GET') return { status: 405 };
    return (req.method === 'DELETE' ? deleteChangeRequest : updateChangeRequest)(req, context);
  },
});
