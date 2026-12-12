/**
 * Inspections (brief §5.1, §5.3, §8): list and create inspections, read, save and delete one.
 * Finalise and reopen are in inspection-state.ts. A quality check done on a machine is an
 * inspection of kind `quality`, made from a published quality check; a spot check one of kind
 * `spot`, made on the fly on a machine, with no checklist. Every route takes all three.
 *
 *   GET    /api/inspections       inspector  InspectionSummary[] (every kind, started ones), newest
 *                                            number first
 *   POST   /api/inspections       inspector  CreateInspectionRequest, StartQualityCheckRequest
 *                                            for a quality check, or StartSpotCheckRequest for a
 *                                            spot check → 201 Inspection + ETag
 *   GET    /api/inspections/{id}  inspector  Inspection + ETag
 *   PUT    /api/inspections/{id}  inspector  If-Match, InspectionDraftInput → Inspection + ETag
 *   DELETE /api/inspections/{id}  admin      If-Match → 204
 */
import { app } from '@azure/functions';
import {
  CreateInspectionRequestSchema,
  IdSchema,
  INSPECTION_NOUNS,
  InspectionDraftInputSchema,
  newId,
  snapshotTemplate,
  SPOT_CHECK_TEMPLATE,
  spotCheckSnapshot,
  StartQualityCheckRequestSchema,
  StartSpotCheckRequestSchema,
  swedishDay,
  type Inspection,
  type InspectionDraftInput,
  type InspectionFront,
  type InspectionKind,
  type StartSpotCheckRequest,
  type Template,
} from '@modig/shared';
import { z } from 'zod';
import {
  BadRequestError,
  ConflictError,
  endpoint,
  etagHeader,
  idParam,
  json,
  PreconditionFailedError,
  readJsonBody,
  requireIfMatch,
} from '../lib/http';
import {
  deleteInspection as deleteStoredInspection,
  inspectionNotFound,
  loadInspection,
  loadStartedSummaries,
  nextInspectionNumber,
  notStartedMessage,
  syncSettled,
  writeInspection,
} from '../lib/inspections';
import { loadMachine, machineNotFound } from '../lib/machines';
import { loadLatestPublished, loadTemplate, templateNotFound } from '../lib/templates';
import type { User } from '../lib/auth';

const finalisedMessage = (kind: InspectionKind) =>
  `This ${INSPECTION_NOUNS[kind]} is finalised – an admin must reopen it.`;

/**
 * Started inspections only: a machine's check that is not started has no number and nothing in
 * it, and is shown on its machine's page (GET /api/machines/{id}).
 */
export const listInspections = endpoint({ role: 'inspector' }, async () =>
  json(200, await loadStartedSummaries()),
);

/** What every create body from a template has; the rest depends on the template's kind. */
const CreateBodySchema = z.object({ templateId: IdSchema, front: z.unknown() });
/** A spot check's request says so itself: it names no template. */
const SpotBodySchema = z.object({ kind: z.literal('spot') });

/**
 * Starts from a frozen copy of the template's latest published revision (brief §4). A final
 * inspection template makes a final inspection (FI- number); a quality check makes a quality check
 * done on its machine (kind `quality`, QC- number), with the shorter front page of
 * StartQualityCheckRequest. The body is checked against the kind's request once the template is
 * known.
 */
export const createInspection = endpoint({ role: 'inspector' }, async (req, _context, user) => {
  const request = await readJsonBody(req, z.unknown());
  if (SpotBodySchema.safeParse(request).success) {
    return startSpotCheck(parseBody(StartSpotCheckRequestSchema, request), user);
  }
  const body = parseBody(CreateBodySchema, request);
  const template = await loadTemplate(body.templateId);
  if (!template) throw templateNotFound();
  const kind = template.draft.kind;
  // Refused before a number is taken: it can never succeed, so it is no conflict.
  if (kind === 'assembly') {
    throw new BadRequestError('An assembly instruction can’t be used for an inspection.');
  }
  if (kind === 'machine') {
    throw new BadRequestError(
      'An inspection is started from a final inspection or a quality check, not from a machine template.',
    );
  }
  const front = createFront(kind, body);
  const revision = await loadLatestPublished(template);
  if (!revision) {
    throw new ConflictError(
      kind === 'quality'
        ? 'Publish the quality check first.'
        : 'Publish the final inspection first.',
    );
  }
  // A general card's quality check is no model's: it is done as one of a machine's checks, which
  // have the machine's model (and its deviations are kept by model).
  const { modelCode } = revision;
  if (!modelCode) {
    throw new BadRequestError('Add this quality check to a machine and do it there.');
  }

  // Taken last, so a refused request never uses up a number.
  const number = await nextInspectionNumber(kind);
  const now = new Date().toISOString();
  const inspection: Inspection = {
    id: newId(),
    kind,
    number,
    templateId: body.templateId,
    templateRevision: revision.revision,
    templateSnapshot: snapshotTemplate(revision),
    front: front(revision, modelCode),
    results: {},
    extraDeviations: [],
    state: 'in_progress',
    createdAt: now,
    createdBy: user.email,
    updatedAt: now,
    updatedBy: user.email,
  };
  // Nothing to sync yet: a new inspection has no deviations.
  const etag = await writeInspection(inspection, { ifNoneMatch: '*' });
  return json(201, inspection, etagHeader(etag));
});

/**
 * A spot check on a machine: in progress from the start, with the next number of its series
 * (SC-), no checklist and no findings yet. Its front page is the machine's (Machine ID, model and
 * serial number), today's date and whoever starts it; what was looked at can be said now or on
 * its page.
 */
async function startSpotCheck({ machineId, about }: StartSpotCheckRequest, user: User) {
  const machine = await loadMachine(machineId);
  if (!machine) throw machineNotFound();
  const { machineName, modelCode, serialNumber } = machine.data;
  // Taken last, so a refused request never uses up a number.
  const number = await nextInspectionNumber('spot');
  const now = new Date();
  const inspection: Inspection = {
    id: newId(),
    kind: 'spot',
    number,
    ...SPOT_CHECK_TEMPLATE,
    machineRef: machineId,
    templateSnapshot: spotCheckSnapshot(),
    front: {
      machineName,
      modelCode,
      serialNumber,
      participants: [user.name || user.email],
      location: '',
      date: swedishDay(now),
      ...(about && { about }),
    },
    results: {},
    extraDeviations: [],
    state: 'in_progress',
    createdAt: now.toISOString(),
    createdBy: user.email,
    updatedAt: now.toISOString(),
    updatedBy: user.email,
  };
  // Nothing to sync yet: a new spot check has found nothing.
  const etag = await writeInspection(inspection, { ifNoneMatch: '*' });
  return json(201, inspection, etagHeader(etag));
}

/**
 * The new inspection's front page from the request, checked against its kind's rules (400 with
 * the problems, as any invalid body). A final inspection takes the template's cover photo unless
 * it has one of its own; a quality check has no location or photo.
 */
function createFront(
  kind: 'final' | 'quality',
  body: z.infer<typeof CreateBodySchema>,
): (revision: Template, modelCode: string) => InspectionFront {
  if (kind === 'quality') {
    const { front } = parseBody(StartQualityCheckRequestSchema, body);
    return (_revision, modelCode) => ({
      machineName: front.machineName,
      modelCode,
      serialNumber: front.serialNumber,
      participants: front.participants,
      location: '',
      date: front.date,
    });
  }
  const { front } = parseBody(CreateInspectionRequestSchema, body);
  return (revision, modelCode) => ({
    ...front,
    modelCode,
    // Images never change, so the inspection can share the template's cover photo.
    photoId: front.photoId ?? revision.coverImageId,
  });
}

function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new BadRequestError('The request body is invalid.', result.error.issues);
  }
  return result.data;
}

export const getInspection = endpoint({ role: 'inspector' }, async (req) => {
  const stored = await loadInspection(idParam(req));
  if (!stored) throw inspectionNotFound();
  return json(200, stored.data, etagHeader(stored.etag));
});

/**
 * Autosave. Only front page, results and extra deviations come from the client; the snapshot,
 * number, model and state never change here. The blob is written first and is the truth: if the
 * deviation sync fails after it, the save still succeeds and the next write syncs again. The sync
 * checks the blob afterwards, so a slow one can't undo a newer write's (`syncSettled`).
 */
export const saveInspection = endpoint({ role: 'inspector' }, async (req, context, user) => {
  const id = idParam(req);
  const ifMatch = requireIfMatch(req);
  const input = await readJsonBody(req, InspectionDraftInputSchema);

  const current = await loadInspection(id);
  if (!current) throw inspectionNotFound();
  // Checked before anything else, so an outdated page always gets the conflict.
  if (current.etag !== ifMatch) throw new PreconditionFailedError();
  if (current.data.state === 'finalised') {
    throw new ConflictError(finalisedMessage(current.data.kind));
  }
  if (current.data.state === 'not_started') throw new ConflictError(notStartedMessage);
  checkIds(current.data, input);

  const inspection: Inspection = {
    ...current.data,
    front: savedFront(current.data, input),
    results: input.results,
    extraDeviations: input.extraDeviations,
    updatedAt: new Date().toISOString(),
    updatedBy: user.email,
  };
  const etag = await writeInspection(inspection, { ifMatch });
  await syncSettled(inspection, etag, context).catch((error: unknown) => {
    context.warn(`Saved inspection ${id}; syncing its deviations failed`, error);
  });
  return json(200, inspection, etagHeader(etag));
});

/**
 * Deletes an inspection for good, in progress or finalised (mainly to clear out trial ones while
 * setting the app up). If-Match is the version the admin is looking at, so nobody's newer save is
 * deleted unseen. Its deviation rows and the photos only it uses go with it.
 */
export const deleteInspection = endpoint({ role: 'admin' }, async (req, context) => {
  const id = idParam(req);
  const ifMatch = requireIfMatch(req);
  const current = await loadInspection(id);
  if (!current) throw inspectionNotFound();
  // As for saves: an outdated page sees the conflict, before anything is deleted.
  if (current.etag !== ifMatch) throw new PreconditionFailedError();
  await deleteStoredInspection(current.data, ifMatch, context);
  return { status: 204 };
});

/**
 * The front page as saved: the model never changes, and a quality check never gets the fields its
 * front page doesn't have (location, photo), whatever is sent. A machine's check has its machine's
 * Machine ID and serial number (they are edited on the machine), whatever is sent. A spot check's
 * is its machine's too: only who did it, the date and what was looked at are its own.
 */
function savedFront(current: Inspection, input: InspectionDraftInput): InspectionFront {
  const { modelCode } = current.front;
  const machine = current.machineRef
    ? { machineName: current.front.machineName, serialNumber: current.front.serialNumber }
    : {};
  const { machineName, serialNumber, participants, date } = input.front;
  const short = { machineName, modelCode, serialNumber, participants, location: '', date };
  switch (current.kind) {
    case 'quality':
      return { ...short, ...machine };
    case 'spot': {
      // Kept as typed, like every other text of a draft (the page compares what it sent with
      // what came back); nothing typed is no text at all.
      const { about } = input.front;
      return { ...short, ...machine, ...(about && { about }) };
    }
    case 'final': {
      // Only a spot check says what was looked at.
      const { about: _about, ...front } = input.front;
      return { ...front, ...machine, modelCode };
    }
  }
}

/**
 * Results must belong to rows of the frozen checklist. Extra deviation ids share the deviation
 * table's RowKeys with those rows, so they must be unique and never equal a row id.
 */
function checkIds(inspection: Inspection, input: InspectionDraftInput): void {
  const itemIds = new Set(
    inspection.templateSnapshot.sections.flatMap((section) => section.items.map((item) => item.id)),
  );
  const unknown = Object.keys(input.results).filter((itemId) => !itemIds.has(itemId));
  if (unknown.length > 0) {
    throw new BadRequestError(`These rows are not in this inspection: ${unknown.join(', ')}.`);
  }
  const used = new Set(itemIds);
  const clashes = new Set<string>();
  for (const { id } of input.extraDeviations) {
    if (used.has(id)) clashes.add(id);
    used.add(id);
  }
  if (clashes.size > 0) {
    throw new BadRequestError(`Each extra deviation needs its own id: ${[...clashes].join(', ')}.`);
  }
}

// One function per route; the methods share it (keeps the registration count low).
app.http('inspections', {
  methods: ['GET', 'POST'],
  authLevel: 'anonymous',
  route: 'inspections',
  handler: (req, context) =>
    (req.method === 'POST' ? createInspection : listInspections)(req, context),
});

app.http('inspection', {
  methods: ['GET', 'PUT', 'DELETE'],
  authLevel: 'anonymous',
  route: 'inspections/{id}',
  handler: (req, context) =>
    (req.method === 'PUT'
      ? saveInspection
      : req.method === 'DELETE'
        ? deleteInspection
        : getInspection)(req, context),
});
