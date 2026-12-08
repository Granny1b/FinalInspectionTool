/**
 * Change requests: anyone signed in flags a step of an assembly instruction, or a row of a quality
 * check being done; admins see them, mark them fixed, reopen and delete them.
 */
import type * as AzureFunctions from '@azure/functions';
import type { HttpRequest, HttpResponseInit, InvocationContext } from '@azure/functions';
import {
  ChangeRequestListSchema,
  ChangeRequestSchema,
  ChangeRequestSummarySchema,
  MachineDetailSchema,
  newId,
} from '@modig/shared';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { context, principal, request } from '../../test/requests';
import {
  draftTemplate,
  resetStorage,
  sampleInspection,
  storeTemplate,
  useTestStorage,
  writeSettings,
} from '../../test/storage';
import { writeInspection } from '../lib/inspections';
import {
  changeRequestSummary,
  createChangeRequest,
  deleteChangeRequest,
  listChangeRequests,
  updateChangeRequest,
} from './change-requests';
import { addMachineAssembly } from './machine-assemblies';
import { createMachine } from './machines';

vi.mock('@azure/functions', async (importOriginal) => ({
  ...(await importOriginal<typeof AzureFunctions>()),
  app: { http: () => undefined },
}));

const sam = principal('sam.andersson@modig.se', ['inspector']);
const admin = principal('boss@modig.se', ['admin']);
const elin = principal('elin.berg@modig.se', ['contributor']);

beforeAll(useTestStorage);
beforeEach(async () => {
  await resetStorage();
  await writeSettings();
});

type Handler = (req: HttpRequest, context: InvocationContext) => Promise<HttpResponseInit>;
const call = (
  handler: Handler,
  options: {
    who?: ReturnType<typeof principal>;
    method?: string;
    id?: string;
    body?: unknown;
  } = {},
) =>
  handler(
    request({
      principal: options.who ?? sam,
      method: options.method ?? 'GET',
      ...(options.id && { params: { id: options.id } }),
      ...(options.body !== undefined && { body: JSON.stringify(options.body) }),
    }),
    context(),
  );

/** A published assembly instruction: one task, two steps. */
async function instruction() {
  const template = draftTemplate({
    kind: 'assembly',
    name: 'RMMG build',
    revision: 2,
    sections: [
      {
        id: newId(),
        title: 'Base',
        items: [
          { id: newId(), text: 'Mount Pan' },
          { id: newId(), text: 'Mount Coolant pipes' },
        ],
      },
    ],
  });
  await storeTemplate(template, [1]);
  return { template, steps: template.sections[0]!.items.map((item) => item.id) };
}

const flag = (body: unknown, who = sam) => call(createChangeRequest, { who, method: 'POST', body });

describe('flagging a step', () => {
  it('records the step as it read, who flagged it and when', async () => {
    const { template, steps } = await instruction();
    const response = await flag({
      templateId: template.id,
      itemId: steps[1],
      message: '  The washers are missing from the bolt list.  ',
    });
    expect(response.status).toBe(201);
    expect(ChangeRequestSchema.parse(response.jsonBody)).toMatchObject({
      templateId: template.id,
      itemId: steps[1],
      templateName: 'RMMG build',
      modelCode: 'RMMG',
      templateRevision: 1,
      taskTitle: 'Base',
      stepRef: '1.2',
      stepText: 'Mount Coolant pipes',
      message: 'The washers are missing from the bolt list.',
      createdBy: 'sam.andersson@modig.se',
      status: 'open',
    });
  });

  it('remembers the machine when it is flagged on one', async () => {
    const { template, steps } = await instruction();
    const made = await call(createMachine, {
      method: 'POST',
      body: { machineName: 'Magellan#1', modelCode: 'RMMG', serialNumber: '1', templateIds: [] },
    });
    const machineId = MachineDetailSchema.parse(made.jsonBody).machine.id;
    const body = { templateId: template.id, itemId: steps[0], message: 'Wrong part', machineId };
    // Not bound to the machine yet.
    expect((await flag(body)).status).toBe(404);
    await call(addMachineAssembly, {
      method: 'POST',
      id: machineId,
      body: { templateId: template.id },
    });
    expect(ChangeRequestSchema.parse((await flag(body)).jsonBody)).toMatchObject({
      machineRef: machineId,
      machineName: 'Magellan#1',
      stepRef: '1.1',
    });
  });

  it('refuses an empty message, an unknown step and a checklist', async () => {
    const { template, steps } = await instruction();
    const checklist = draftTemplate({ revision: 2 });
    await storeTemplate(checklist, [1]);
    expect((await flag({ templateId: template.id, itemId: steps[0], message: ' ' })).status).toBe(
      400,
    );
    expect((await flag({ templateId: template.id, itemId: newId(), message: 'x' })).status).toBe(
      400,
    );
    expect(
      (
        await flag({
          templateId: checklist.id,
          itemId: checklist.sections[0]!.items[0]!.id,
          message: 'x',
        })
      ).status,
    ).toBe(404);
  });
});

describe('flagging a row of a quality check', () => {
  /** A quality check being done on Magellan#1: two sections, three rows. */
  async function check(overrides: Parameters<typeof sampleInspection>[0] = {}) {
    const template = draftTemplate({
      kind: 'quality',
      name: 'Quality check – Pre start up',
      status: 'published',
      revision: 3,
    });
    const inspection = sampleInspection(
      {
        kind: 'quality',
        number: 'QC-2026-0007',
        front: {
          machineName: 'Magellan#1',
          modelCode: 'RMMG',
          serialNumber: 'RM-2026-016',
          participants: ['Sam Andersson'],
          location: '',
          date: '2026-11-06',
        },
        ...overrides,
      },
      template,
    );
    await writeInspection(inspection, { ifNoneMatch: '*' });
    return { template, inspection, rows: template.sections.flatMap((section) => section.items) };
  }

  it('records the row as it reads in the check, the quality check and the machine', async () => {
    const machineRef = newId();
    const { template, inspection, rows } = await check({ machineRef });
    const response = await flag({
      inspectionId: inspection.id,
      itemId: rows[1]!.id,
      message: 'The end stops are checked in the next section too.',
    });
    expect(response.status).toBe(201);
    const request = ChangeRequestSchema.parse(response.jsonBody);
    expect(request).toMatchObject({
      kind: 'quality',
      templateId: template.id,
      itemId: rows[1]!.id,
      templateName: 'Quality check – Pre start up',
      modelCode: 'RMMG',
      templateRevision: 3,
      taskTitle: 'Loading area',
      stepRef: '1.b',
      stepText: 'Pallet changer - Check end stops',
      machineRef,
      machineName: 'Magellan#1',
      inspectionId: inspection.id,
      inspectionNumber: 'QC-2026-0007',
      createdBy: 'sam.andersson@modig.se',
      status: 'open',
    });
    // Among the admins' requests, with the instructions'.
    const list = ChangeRequestListSchema.parse(
      (await call(listChangeRequests, { who: admin })).jsonBody,
    );
    expect(list.map((entry) => entry.id)).toEqual([request.id]);
  });

  it('works on a check without a machine or a number, and names the row of a later section', async () => {
    const { inspection, rows } = await check({ number: '', state: 'not_started' });
    const request = ChangeRequestSchema.parse(
      (await flag({ inspectionId: inspection.id, itemId: rows[2]!.id, message: 'Wrong label' }))
        .jsonBody,
    );
    expect(request).toMatchObject({ stepRef: '2.a', taskTitle: 'Electrical cabinets' });
    expect(request.machineRef).toBeUndefined();
    expect(request.inspectionNumber).toBeUndefined();
  });

  it('refuses a row that is not in the check, a final inspection and an unknown check', async () => {
    const { inspection, rows } = await check();
    const final = sampleInspection();
    await writeInspection(final, { ifNoneMatch: '*' });
    expect(
      (await flag({ inspectionId: inspection.id, itemId: newId(), message: 'x' })).status,
    ).toBe(400);
    expect(
      (await flag({ inspectionId: inspection.id, itemId: rows[0]!.id, message: '  ' })).status,
    ).toBe(400);
    expect(
      (
        await flag({
          inspectionId: final.id,
          itemId: final.templateSnapshot.sections[0]!.items[0]!.id,
          message: 'x',
        })
      ).status,
    ).toBe(404);
    expect((await flag({ inspectionId: newId(), itemId: rows[0]!.id, message: 'x' })).status).toBe(
      404,
    );
  });

  it('reads requests stored before quality checks could be flagged as an instruction’s', () => {
    const stored = {
      id: newId(),
      templateId: newId(),
      itemId: newId(),
      templateName: 'RMMG build',
      modelCode: 'RMMG',
      templateRevision: 1,
      taskTitle: 'Base',
      stepRef: '1.2',
      stepText: 'Mount Pan',
      message: 'Wrong part',
      createdAt: '2026-11-24T08:00:00.000Z',
      createdBy: 'sam.andersson@modig.se',
      status: 'open',
    };
    expect(ChangeRequestSchema.parse(stored).kind).toBe('assembly');
  });
});

describe('the list of those who write the instructions', () => {
  it('is not the inspectors’; open first, with the open count', async () => {
    const { template, steps } = await instruction();
    await flag({ templateId: template.id, itemId: steps[0], message: 'First' });
    const second = ChangeRequestSchema.parse(
      (await flag({ templateId: template.id, itemId: steps[1], message: 'Second' })).jsonBody,
    );
    expect((await call(listChangeRequests)).status).toBe(403);
    expect((await call(changeRequestSummary)).status).toBe(403);
    const list = ChangeRequestListSchema.parse(
      (await call(listChangeRequests, { who: admin })).jsonBody,
    );
    expect(list.map((entry) => entry.message)).toEqual(['Second', 'First']);
    expect(
      ChangeRequestSummarySchema.parse((await call(changeRequestSummary, { who: admin })).jsonBody),
    ).toEqual({ open: 2 });

    // Fixed with a note: it goes after the open one; reopened, the note and who fixed it go.
    const fix = { who: admin, method: 'POST', id: second.id };
    expect(
      (await call(updateChangeRequest, { ...fix, who: sam, body: { status: 'fixed' } })).status,
    ).toBe(403);
    const fixed = ChangeRequestSchema.parse(
      (await call(updateChangeRequest, { ...fix, body: { status: 'fixed', resolution: 'Added.' } }))
        .jsonBody,
    );
    expect(fixed).toMatchObject({
      status: 'fixed',
      fixedBy: 'boss@modig.se',
      resolution: 'Added.',
    });
    const after = ChangeRequestListSchema.parse(
      (await call(listChangeRequests, { who: admin })).jsonBody,
    );
    expect(after.map((entry) => entry.status)).toEqual(['open', 'fixed']);
    const reopened = ChangeRequestSchema.parse(
      (await call(updateChangeRequest, { ...fix, body: { status: 'open' } })).jsonBody,
    );
    expect(reopened.fixedBy).toBeUndefined();
    expect(reopened.resolution).toBeUndefined();

    // A contributor sees them and marks them fixed, as the one who fixes the instruction; deleting
    // one is the admins'.
    expect(
      ChangeRequestListSchema.parse((await call(listChangeRequests, { who: elin })).jsonBody),
    ).toHaveLength(2);
    expect(
      ChangeRequestSummarySchema.parse((await call(changeRequestSummary, { who: elin })).jsonBody),
    ).toEqual({ open: 2 });
    expect(
      ChangeRequestSchema.parse(
        (await call(updateChangeRequest, { ...fix, who: elin, body: { status: 'fixed' } }))
          .jsonBody,
      ),
    ).toMatchObject({ status: 'fixed', fixedBy: 'elin.berg@modig.se' });
    expect((await call(deleteChangeRequest, { ...fix, who: elin, method: 'DELETE' })).status).toBe(
      403,
    );

    expect((await call(deleteChangeRequest, { ...fix, method: 'DELETE' })).status).toBe(204);
    expect((await call(deleteChangeRequest, { ...fix, method: 'DELETE' })).status).toBe(404);
    expect((await call(updateChangeRequest, { ...fix, body: { status: 'fixed' } })).status).toBe(
      404,
    );
  });
});
