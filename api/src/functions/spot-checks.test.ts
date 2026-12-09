/**
 * Spot checks: an inspection made on the fly on a machine (kind `spot`, SC- numbers), without a
 * checklist. What it finds are deviations like any other: in the table, in a log of their own and
 * on the machine, but in no build step and not in Insights.
 */
import type * as AzureFunctions from '@azure/functions';
import type { HttpRequest, HttpResponseInit, InvocationContext } from '@azure/functions';
import {
  ApiErrorSchema,
  DeviationLogSchema,
  InsightsSchema,
  InspectionListSchema,
  InspectionSchema,
  MachineDashboardSchema,
  MachineDetailSchema,
  machineStage,
  newId,
  overallProgress,
  SPOT_CHECK_TEMPLATE_ID,
  type ApiError,
  type ExtraDeviation,
  type Inspection,
  type InspectionDraftInput,
} from '@modig/shared';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { context, principal, request } from '../../test/requests';
import {
  draftTemplate,
  resetStorage,
  storeTemplate,
  useTestStorage,
  writeSettings,
} from '../../test/storage';
import { clearRevisionCache } from '../lib/insights';
import { deviationsTable } from '../lib/storage';
import { exportDeviationLogCsv, getDeviationLog } from './deviations';
import { setFollowUp } from './follow-ups';
import { getInsights } from './insights';
import { finaliseInspection, reopenInspection } from './inspection-state';
import {
  createInspection,
  deleteInspection,
  getInspection,
  listInspections,
  saveInspection,
} from './inspections';
import { linkMachine, saveChecklist, startCheck, updateToTemplate } from './machine-checks';
import { createMachine, deleteMachine, getMachine, listMachines } from './machines';

vi.mock('@azure/functions', async (importOriginal) => ({
  ...(await importOriginal<typeof AzureFunctions>()),
  app: { http: () => undefined },
}));

const inspector = principal('sam.andersson@modig.se', ['inspector']);
const admin = principal('boss@modig.se', ['admin']);

const year = new Date().toLocaleString('en', { timeZone: 'Europe/Stockholm', year: 'numeric' });

beforeAll(useTestStorage);
beforeEach(async () => {
  await resetStorage();
  await writeSettings();
  clearRevisionCache();
});

const etagOf = (response: HttpResponseInit) => new Headers(response.headers).get('ETag')!;
const errorOf = (response: HttpResponseInit): ApiError => ApiErrorSchema.parse(response.jsonBody);
const inspectionOf = (response: HttpResponseInit) => InspectionSchema.parse(response.jsonBody);
const detailOf = (response: HttpResponseInit) => MachineDetailSchema.parse(response.jsonBody);

type Handler = (req: HttpRequest, context: InvocationContext) => Promise<HttpResponseInit>;

function call(
  handler: Handler,
  {
    who = inspector,
    method = 'GET',
    id,
    key,
    body,
    ifMatch,
    query,
  }: {
    who?: ReturnType<typeof principal>;
    method?: string;
    id?: string;
    key?: string;
    body?: unknown;
    ifMatch?: string;
    query?: Record<string, string>;
  } = {},
) {
  return handler(
    request({
      principal: who,
      method,
      ...(id && { params: { id, ...(key && { key }) } }),
      ...(body !== undefined && { body: JSON.stringify(body) }),
      ...(ifMatch && { headers: { 'If-Match': ifMatch } }),
      ...(query && { query }),
    }),
    context(),
  );
}

/** A machine of RigiMill MG with its final inspection (not started), or without any check. */
async function machine(fields: { machineName?: string; withFinal?: boolean } = {}) {
  const templateIds: string[] = [];
  if (fields.withFinal) {
    const final = draftTemplate({ revision: 2 });
    await storeTemplate(final, [1]);
    templateIds.push(final.id);
  }
  const response = await call(createMachine, {
    method: 'POST',
    body: {
      machineName: fields.machineName ?? 'Magellan#3',
      modelCode: 'RMMG',
      serialNumber: '2027',
      templateIds,
    },
  });
  expect(response.status).toBe(201);
  return { detail: detailOf(response), etag: etagOf(response) };
}

async function spotCheck(machineId: string, extra: object = {}, who = inspector) {
  const response = await call(createInspection, {
    who,
    method: 'POST',
    body: { kind: 'spot', machineId, ...extra },
  });
  expect(response.status).toBe(201);
  return { inspection: inspectionOf(response), etag: etagOf(response) };
}

function draftOf({ front, results, extraDeviations }: Inspection): InspectionDraftInput {
  const { modelCode: _model, ...rest } = front;
  return { front: rest, results, extraDeviations };
}

async function save(inspection: Inspection, etag: string, patch: Partial<InspectionDraftInput>) {
  const response = await call(saveInspection, {
    method: 'PUT',
    id: inspection.id,
    body: { ...draftOf(inspection), ...patch },
    ifMatch: etag,
  });
  expect(response.status).toBe(200);
  return { inspection: inspectionOf(response), etag: etagOf(response) };
}

const finding = (fields: Partial<ExtraDeviation> = {}): ExtraDeviation => ({
  id: newId(),
  description: 'Coolant hose chafes against the cable chain',
  comment: 'Behind the cabinet, where the chain turns.\nThe sleeve is worn through.',
  resp: 'Mechanics',
  severity: 'major',
  ...fields,
});

async function machineDetail(id: string) {
  return detailOf(await call(getMachine, { id }));
}

async function log(query: Record<string, string> = {}) {
  const response = await call(getDeviationLog, { query });
  expect(response.status).toBe(200);
  return DeviationLogSchema.parse(response.jsonBody);
}

async function tableRows(inspectionId: string) {
  const rows: Record<string, unknown>[] = [];
  for await (const entity of deviationsTable().listEntities<Record<string, unknown>>()) {
    if (entity.inspectionId === inspectionId) rows.push(entity);
  }
  return rows;
}

describe('POST /api/inspections { kind: "spot" }', () => {
  it('starts a spot check on the machine: in progress, numbered SC-, without a checklist', async () => {
    const { detail } = await machine();
    const { inspection, etag } = await spotCheck(detail.machine.id);
    expect(etag).toBeTruthy();
    expect(inspection).toMatchObject({
      kind: 'spot',
      number: `SC-${year}-0001`,
      state: 'in_progress',
      machineRef: detail.machine.id,
      templateId: SPOT_CHECK_TEMPLATE_ID,
      templateRevision: 1,
      templateSnapshot: { name: 'Spot check', sections: [] },
      results: {},
      extraDeviations: [],
      createdBy: 'sam.andersson@modig.se',
    });
    // Its front page is the machine's; whoever starts it did it, today.
    expect(inspection.front).toMatchObject({
      machineName: 'Magellan#3',
      modelCode: 'RMMG',
      serialNumber: '2027',
      location: '',
    });
    expect(inspection.front.participants).toHaveLength(1);
    expect(inspection.front.date).toMatch(new RegExp(`^${year}-\\d\\d-\\d\\d$`));
    expect(inspection.front.about).toBeUndefined();

    // Read back as it was answered.
    const read = await call(getInspection, { id: inspection.id });
    expect(inspectionOf(read)).toEqual(inspection);
    expect(etagOf(read)).toBe(etag);
  });

  it('numbers them in a series of their own, and takes what was looked at', async () => {
    const { detail } = await machine({ withFinal: true });
    const started = await call(startCheck, {
      method: 'POST',
      id: detail.checks[0]!.id,
      body: {},
    });
    expect(inspectionOf(started).number).toBe(`FI-${year}-0001`);
    const first = await spotCheck(detail.machine.id, { about: '  Cable routing  ' });
    const second = await spotCheck(detail.machine.id);
    expect(first.inspection.number).toBe(`SC-${year}-0001`);
    expect(first.inspection.front.about).toBe('Cable routing');
    expect(second.inspection.number).toBe(`SC-${year}-0002`);
  });

  it('404 for a machine that does not exist, 400 for a bad request, using up no number', async () => {
    const missing = await call(createInspection, {
      method: 'POST',
      body: { kind: 'spot', machineId: newId() },
    });
    expect(missing.status).toBe(404);
    const { detail } = await machine();
    for (const body of [
      { kind: 'spot' },
      { kind: 'spot', machineId: 'not an id' },
      { kind: 'spot', machineId: detail.machine.id, about: 'x'.repeat(201) },
    ]) {
      expect((await call(createInspection, { method: 'POST', body })).status).toBe(400);
    }
    expect((await spotCheck(detail.machine.id)).inspection.number).toBe(`SC-${year}-0001`);
  });

  it('401 without a client principal, 403 without an app role', async () => {
    const { detail } = await machine();
    const body = JSON.stringify({ kind: 'spot', machineId: detail.machine.id });
    expect((await createInspection(request({ method: 'POST', body }), context())).status).toBe(401);
    const nobody = request({ principal: principal('x@modig.se', []), method: 'POST', body });
    expect((await createInspection(nobody, context())).status).toBe(403);
  });
});

describe('a spot check’s findings', () => {
  it('saves what was looked at and the findings, each a deviation of kind spot in the table', async () => {
    const { detail } = await machine();
    const { inspection, etag } = await spotCheck(detail.machine.id);
    const first = finding();
    const second = finding({
      description: 'Screw missing in the lower cover',
      comment: '',
      resp: 'Electrical',
      severity: 'minor',
    });
    const saved = await save(inspection, etag, {
      front: { ...draftOf(inspection).front, about: 'Cable routing behind the cabinet' },
      extraDeviations: [first, second],
    });
    expect(saved.inspection.front.about).toBe('Cable routing behind the cabinet');
    expect(saved.inspection.extraDeviations).toEqual([first, second]);

    const rows = await tableRows(inspection.id);
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.kind === 'spot')).toBe(true);
    expect(rows.map((row) => row.deviationNumber).sort()).toEqual(['D-01', 'D-02']);
    expect(rows.find((row) => String(row.rowKey).endsWith(first.id))).toMatchObject({
      inspectionNumber: inspection.number,
      machineName: 'Magellan#3',
      checkpointText: 'Coolant hose chafes against the cable chain',
      comment: 'Behind the cabinet, where the chain turns.\nThe sleeve is worn through.',
      resp: 'Mechanics',
      severity: 'major',
      status: 'open',
    });

    // Nothing typed is no text at all; the machine's facts stay the machine's.
    const cleared = await save(saved.inspection, saved.etag, {
      front: {
        ...draftOf(saved.inspection).front,
        about: '',
        machineName: 'Something else',
        serialNumber: '1',
      },
    });
    expect(cleared.inspection.front.about).toBeUndefined();
    expect(cleared.inspection.front).toMatchObject({
      machineName: 'Magellan#3',
      serialNumber: '2027',
    });
  });

  it('finalises without findings, and refuses one without a title', async () => {
    const { detail } = await machine();
    const empty = await spotCheck(detail.machine.id);
    const done = await call(finaliseInspection, {
      method: 'POST',
      id: empty.inspection.id,
      ifMatch: empty.etag,
    });
    expect(done.status).toBe(200);
    expect(inspectionOf(done).state).toBe('finalised');

    const other = await spotCheck(detail.machine.id);
    const saved = await save(other.inspection, other.etag, {
      extraDeviations: [finding(), finding({ description: '   ' })],
    });
    const refused = await call(finaliseInspection, {
      method: 'POST',
      id: other.inspection.id,
      ifMatch: saved.etag,
    });
    expect(refused.status).toBe(400);
    // Its only problem: a spot check has no front page to fill in.
    expect(errorOf(refused).message).toBe('Fix one problem before finalising.');
    expect(JSON.stringify(errorOf(refused).details)).toContain('Finding D-02 needs a title.');
  });

  it('locks a finalised spot check until an admin reopens it', async () => {
    const { detail } = await machine();
    const { inspection, etag } = await spotCheck(detail.machine.id);
    const saved = await save(inspection, etag, { extraDeviations: [finding()] });
    const done = await call(finaliseInspection, {
      method: 'POST',
      id: inspection.id,
      ifMatch: saved.etag,
    });
    expect(done.status).toBe(200);
    const locked = await call(saveInspection, {
      method: 'PUT',
      id: inspection.id,
      body: draftOf(inspectionOf(done)),
      ifMatch: etagOf(done),
    });
    expect(locked.status).toBe(409);
    expect(errorOf(locked).message).toBe('This spot check is finalised – an admin must reopen it.');
    const byInspector = await call(reopenInspection, {
      method: 'POST',
      id: inspection.id,
      ifMatch: etagOf(done),
    });
    expect(byInspector.status).toBe(403);
    const reopened = await call(reopenInspection, {
      who: admin,
      method: 'POST',
      id: inspection.id,
      ifMatch: etagOf(done),
    });
    expect(reopened.status).toBe(200);
    expect(inspectionOf(reopened).state).toBe('in_progress');
  });

  it('has no checklist to edit or update, and stays on its machine', async () => {
    const { detail } = await machine();
    const other = await machine({ machineName: 'Magellan#4' });
    const { inspection, etag } = await spotCheck(detail.machine.id);
    const checklist = await call(saveChecklist, {
      who: admin,
      method: 'PUT',
      id: inspection.id,
      body: { sections: [] },
      ifMatch: etag,
    });
    expect(checklist.status).toBe(409);
    expect(errorOf(checklist).message).toBe('A spot check has no checklist: it is what was found.');
    const update = await call(updateToTemplate, {
      who: admin,
      method: 'POST',
      id: inspection.id,
      body: { revision: 2 },
      ifMatch: etag,
    });
    expect(update.status).toBe(409);
    const moved = await call(linkMachine, {
      who: admin,
      method: 'PUT',
      id: inspection.id,
      body: { machineRef: other.detail.machine.id },
      ifMatch: etag,
    });
    expect(moved.status).toBe(409);
    expect(errorOf(moved).message).toBe('A spot check belongs to its machine and can’t be moved.');
    expect((await machineDetail(other.detail.machine.id)).checks).toEqual([]);
  });
});

describe('a machine’s spot checks', () => {
  it('are listed on the machine, the newest first, after its checks, with what a list shows', async () => {
    const { detail } = await machine({ withFinal: true });
    const first = await spotCheck(detail.machine.id);
    const second = await spotCheck(detail.machine.id, { about: 'Cable routing' });
    const photos = [newId(), newId(), newId()].map((imageId) => ({ imageId, annotations: [] }));
    const rendered = newId();
    await save(second.inspection, second.etag, {
      extraDeviations: [
        finding({ photos: [{ ...photos[0]!, renderedImageId: rendered }] }),
        finding({ photos: photos.slice(1) }),
      ],
    });

    const { checks } = await machineDetail(detail.machine.id);
    expect(checks.map((check) => [check.kind, check.number])).toEqual([
      ['final', ''],
      ['spot', second.inspection.number],
      ['spot', first.inspection.number],
    ]);
    expect(checks[1]).toMatchObject({
      state: 'in_progress',
      total: 0,
      filled: 0,
      deviations: { open: 2, closed: 0 },
      changes: null,
      spot: {
        about: 'Cable routing',
        findings: 2,
        // A photo as it was drawn on, when it was.
        photos: [rendered, photos[1]!.imageId, photos[2]!.imageId],
        createdBy: 'sam.andersson@modig.se',
      },
    });
    expect(checks[2]!.spot).toMatchObject({ about: '', findings: 0, photos: [] });
    // The other lists know them as spot checks too.
    const list = InspectionListSchema.parse((await call(listInspections)).jsonBody);
    expect(list.filter((summary) => summary.kind === 'spot')).toHaveLength(2);
  });

  it('are no step of the build: the stage and the percentage are those of its checks', async () => {
    const bare = await machine({ machineName: 'Magellan#4' });
    const { detail } = await machine({ withFinal: true });
    for (const id of [bare.detail.machine.id, detail.machine.id]) {
      const { inspection, etag } = await spotCheck(id);
      await save(inspection, etag, { extraDeviations: [finding()] });
    }
    const machines = MachineDashboardSchema.parse(
      (await call(listMachines, { query: { view: 'dashboard' } })).jsonBody,
    );
    const withFinal = machines.find((entry) => entry.id === detail.machine.id)!;
    expect(withFinal.progress).toMatchObject({
      quality: { total: 0 },
      final: { total: 1, started: 0, finalised: 0 },
      deviations: { open: 1, closed: 0 },
    });
    const final = withFinal.checks.find((check) => check.kind === 'final')!;
    expect(overallProgress(withFinal, { assembly: true })).toEqual({
      done: 0,
      total: final.total,
      percent: 0,
    });
    // A machine with nothing but a spot check still has no checks; what was found is counted.
    const without = machines.find((entry) => entry.id === bare.detail.machine.id)!;
    expect(machineStage(without.progress)).toBe('no_checks');
    expect(without.progress.deviations).toEqual({ open: 1, closed: 0 });
    expect(overallProgress(without, { assembly: true }).percent).toBeNull();
  });

  it('keep the machine from being deleted; an admin deletes a spot check with its rows', async () => {
    const { detail, etag: machineEtag } = await machine();
    const { inspection, etag } = await spotCheck(detail.machine.id);
    const saved = await save(inspection, etag, { extraDeviations: [finding()] });
    const kept = await call(deleteMachine, {
      who: admin,
      method: 'DELETE',
      id: detail.machine.id,
      ifMatch: machineEtag,
    });
    expect(kept.status).toBe(409);

    const byInspector = await call(deleteInspection, {
      method: 'DELETE',
      id: inspection.id,
      ifMatch: saved.etag,
    });
    expect(byInspector.status).toBe(403);
    const deleted = await call(deleteInspection, {
      who: admin,
      method: 'DELETE',
      id: inspection.id,
      ifMatch: saved.etag,
    });
    expect(deleted.status).toBe(204);
    expect(await tableRows(inspection.id)).toEqual([]);
    expect((await machineDetail(detail.machine.id)).checks).toEqual([]);
    const gone = await call(deleteMachine, {
      who: admin,
      method: 'DELETE',
      id: detail.machine.id,
      ifMatch: machineEtag,
    });
    expect(gone.status).toBe(204);
  });
});

describe('spot checks in the deviation log and Insights', () => {
  async function found() {
    const { detail } = await machine({ withFinal: true });
    const { inspection, etag } = await spotCheck(detail.machine.id, { about: 'Cable routing' });
    const first = finding();
    const second = finding({ description: 'Screw missing', comment: '', severity: 'minor' });
    const saved = await save(inspection, etag, { extraDeviations: [first, second] });
    return { detail, inspection: saved.inspection, etag: saved.etag, first, second };
  }

  it('have a log of their own, grouped under the machine, with follow-ups', async () => {
    const { detail, inspection, first, second } = await found();
    const closed = await call(setFollowUp, {
      method: 'PUT',
      id: inspection.id,
      key: second.id,
      body: { status: 'closed', action: 'Screw fitted' },
    });
    expect(closed.status).toBe(200);

    const open = await log({ kind: 'spot' });
    expect(open.entries.map((entry) => [entry.key, entry.status])).toEqual([[first.id, 'open']]);
    expect(open.entries[0]).toMatchObject({
      kind: 'spot',
      inspectionNumber: inspection.number,
      deviationNumber: 'D-01',
      checkpointText: 'Coolant hose chafes against the cable chain',
      machineRef: detail.machine.id,
    });
    expect(open.machines.map((entry) => entry.machineName)).toEqual(['Magellan#3']);
    const all = await log({ kind: 'spot', status: 'all' });
    expect(all.entries.map((entry) => entry.status).sort()).toEqual(['closed', 'open']);
    expect(all.entries.find((entry) => entry.key === second.id)).toMatchObject({
      action: 'Screw fitted',
    });
    // The machine counts them with its deviations.
    const { checks } = await machineDetail(detail.machine.id);
    expect(checks.find((check) => check.kind === 'spot')!.deviations).toEqual({
      open: 1,
      closed: 1,
    });

    // Neither of the other logs has them.
    expect((await log({ status: 'all' })).entries).toEqual([]);
    expect((await log({ kind: 'quality', status: 'all' })).entries).toEqual([]);
  });

  it('exports the log as CSV: Title and Description, in a file named after it', async () => {
    const { inspection } = await found();
    const response = await call(exportDeviationLogCsv, { query: { kind: 'spot' } });
    expect(response.status).toBe(200);
    const lines = String(response.body).slice(1).trimEnd().split('\r\n');
    expect(lines[0]).toContain('Spot check;Date;Deviation ID;Title;Description;Action');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain(`${inspection.number} · D-01`);
    expect(lines[1]).toContain('Coolant hose chafes against the cable chain');
    expect(new Headers(response.headers).get('Content-Disposition')).toContain(
      'Spot check deviations',
    );
  });

  it('are left out of Insights, of either kind', async () => {
    const { inspection, etag } = await found();
    const done = await call(finaliseInspection, {
      method: 'POST',
      id: inspection.id,
      ifMatch: etag,
    });
    expect(done.status).toBe(200);
    const queries: Record<string, string>[] = [{}, { kind: 'quality' }];
    for (const query of queries) {
      const insights = InsightsSchema.parse(
        (await call(getInsights, { who: admin, query })).jsonBody,
      );
      expect(insights.inspections.finalised).toBe(0);
      expect(insights.deviations).toBe(0);
    }
    const refused = await call(getInsights, { who: admin, query: { kind: 'spot' } });
    expect(refused.status).toBe(400);
  });
});
