/**
 * General cards ("CMM", "Pre-assembly"): machine templates without a model. Their quality checks
 * and assembly instructions are under them, they have no final inspections, and any machine, of
 * any model, may be given what they have.
 */
import type * as AzureFunctions from '@azure/functions';
import type { HttpRequest, HttpResponseInit, InvocationContext } from '@azure/functions';
import {
  ApiErrorSchema,
  blobNames,
  CONTAINERS,
  MachineAssemblyDetailSchema,
  MachineDetailSchema,
  newId,
  TemplateDetailSchema,
  TemplateListSchema,
  TemplateSchema,
  type Template,
} from '@modig/shared';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { context, principal, request } from '../../test/requests';
import {
  draftTemplate,
  machineTemplate,
  MODELS,
  resetStorage,
  storeTemplate,
  useTestStorage,
  writeSettings,
} from '../../test/storage';
import { loadSettings } from '../lib/settings';
import { readJson } from '../lib/storage';
import { createInspection } from './inspections';
import { addMachineAssembly } from './machine-assemblies';
import { addMachineCheck, createMachine } from './machines';
import {
  createTemplate,
  deleteTemplate,
  importTemplate,
  listTemplates,
  saveTemplate,
} from './templates';

vi.mock('@azure/functions', async (importOriginal) => ({
  ...(await importOriginal<typeof AzureFunctions>()),
  app: { http: () => undefined },
}));

const admin = principal('boss@modig.se', ['admin']);
const contributor = principal('elin.berg@modig.se', ['contributor']);
const inspector = principal('sam.andersson@modig.se', ['inspector']);

beforeAll(useTestStorage);
beforeEach(async () => {
  await resetStorage();
  await writeSettings();
});

type Handler = (req: HttpRequest, context: InvocationContext) => Promise<HttpResponseInit>;

function call(
  handler: Handler,
  options: { who?: ReturnType<typeof principal>; id?: string; body?: unknown; ifMatch?: string },
) {
  const { who = admin, id, body, ifMatch } = options;
  return handler(
    request({
      principal: who,
      method: body === undefined ? (ifMatch ? 'DELETE' : 'GET') : 'POST',
      ...(id && { params: { id } }),
      ...(body !== undefined && { body: JSON.stringify(body) }),
      ...(ifMatch && { headers: { 'If-Match': ifMatch } }),
    }),
    context(),
  );
}
const create = (body: unknown, who = admin) => call(createTemplate, { who, body });
const draftOf = (response: HttpResponseInit) => TemplateDetailSchema.parse(response.jsonBody).draft;
const messageOf = (response: HttpResponseInit) => ApiErrorSchema.parse(response.jsonBody).message;
const etagOf = (response: HttpResponseInit) => new Headers(response.headers).get('ETag')!;

/** A general card as an admin makes it. */
async function card(name = 'CMM') {
  const response = await create({ general: true, name });
  expect(response.status).toBe(201);
  return { card: draftOf(response), etag: etagOf(response) };
}

/** A published document of `card`: a quality check or an assembly instruction. */
async function published(card: Template, kind: 'quality' | 'assembly', name: string) {
  const document = draftTemplate({ kind, parentId: card.id, name, modelCode: undefined });
  await storeTemplate(document, [1]);
  return document;
}

describe('a general card', () => {
  it('is a machine template without a model, adding none to the settings', async () => {
    const { card: cmm } = await card(' CMM ');
    expect(cmm).toEqual({
      id: expect.any(String),
      kind: 'machine',
      name: 'CMM',
      revision: 1,
      status: 'draft',
      sections: [],
      updatedAt: expect.any(String),
      updatedBy: 'boss@modig.se',
    });
    expect((await loadSettings())?.machineModels).toEqual(MODELS);
    // Any number of them; even two of one name.
    expect((await create({ general: true, name: 'CMM' })).status).toBe(201);
    const list = TemplateListSchema.parse((await call(listTemplates, {})).jsonBody);
    expect(list.filter((entry) => entry.kind === 'machine' && !entry.modelCode)).toHaveLength(2);
  });

  it('is an admin’s to make', async () => {
    expect((await create({ general: true, name: 'CMM' }, contributor)).status).toBe(403);
  });

  it('keeps no model when saved, whatever is sent', async () => {
    const { card: cmm, etag } = await card();
    const saved = await saveTemplate(
      request({
        principal: admin,
        params: { id: cmm.id },
        body: JSON.stringify({ name: 'CMM room', modelCode: 'RMMG', sections: [] }),
        headers: { 'If-Match': etag },
      }),
      context(),
    );
    expect(saved.status).toBe(200);
    const stored = await readJson(
      CONTAINERS.templates,
      blobNames.templateDraft(cmm.id),
      TemplateSchema,
    );
    expect(stored?.data.name).toBe('CMM room');
    expect(stored?.data.modelCode).toBeUndefined();
  });

  it('lets a machine template no more lose its model', async () => {
    const holder = machineTemplate();
    const etag = await storeTemplate(holder);
    const saved = await saveTemplate(
      request({
        principal: admin,
        params: { id: holder.id },
        body: JSON.stringify({ name: 'RigiMill MG', sections: [] }),
        headers: { 'If-Match': etag },
      }),
      context(),
    );
    expect(saved.status).toBe(400);
  });
});

describe('what a general card holds', () => {
  it('quality checks and assembly instructions of its own, no model’s', async () => {
    const { card: cmm } = await card();
    const check = await create(
      { kind: 'quality', parentId: cmm.id, name: 'Probe check' },
      contributor,
    );
    expect(check.status).toBe(201);
    expect(draftOf(check)).toMatchObject({ kind: 'quality', parentId: cmm.id });
    expect(draftOf(check).modelCode).toBeUndefined();

    const instruction = await create(
      { kind: 'assembly', parentId: cmm.id, name: 'Probe calibration' },
      contributor,
    );
    expect(instruction.status).toBe(201);
    expect(draftOf(instruction)).toMatchObject({ kind: 'assembly', parentId: cmm.id });
    expect(draftOf(instruction).modelCode).toBeUndefined();

    const list = TemplateListSchema.parse((await call(listTemplates, {})).jsonBody);
    expect(list.find((entry) => entry.id === draftOf(instruction).id)).toMatchObject({
      parentId: cmm.id,
      publishedModelCode: null,
    });
  });

  it('no final inspection', async () => {
    const { card: cmm } = await card();
    const final = await create({ kind: 'final', parentId: cmm.id, name: 'Start-up' });
    expect(final.status).toBe(400);
    expect(messageOf(final)).toBe('A general card has no final inspections.');
  });

  it('an assembly instruction only of a general card: a model’s is for its model', async () => {
    const holder = machineTemplate();
    await storeTemplate(holder);
    const under = await create({ kind: 'assembly', parentId: holder.id, name: 'Base' });
    expect(under.status).toBe(400);
    expect((await create({ kind: 'assembly', parentId: newId(), name: 'Base' })).status).toBe(404);
  });

  it('imports an assembly instruction file under the card', async () => {
    const { card: cmm } = await card();
    const response = await call(importTemplate, {
      body: {
        kind: 'assembly',
        parentId: cmm.id,
        name: 'Probe calibration',
        file: {
          format: 'modig-final-inspection/assembly-instruction',
          version: 1,
          exportedAt: '2026-12-01T08:00:00.000Z',
          instruction: {
            name: 'Probe calibration',
            tasks: [{ title: 'Calibrate', steps: [{ text: 'Mount the probe' }] }],
          },
        },
      },
    });
    expect(response.status).toBe(201);
    expect(draftOf(response)).toMatchObject({ kind: 'assembly', parentId: cmm.id });
    expect(draftOf(response).modelCode).toBeUndefined();
  });

  it('goes with the card when it is deleted', async () => {
    const { card: cmm, etag } = await card();
    const check = await published(cmm, 'quality', 'Quality check – Probe');
    const instruction = await published(cmm, 'assembly', 'Probe calibration');
    const other = draftTemplate({ kind: 'assembly', name: 'RMMG build' });
    await storeTemplate(other, [1]);
    expect((await call(deleteTemplate, { id: cmm.id, ifMatch: etag })).status).toBe(204);
    const left = TemplateListSchema.parse((await call(listTemplates, {})).jsonBody);
    expect(left.map((entry) => entry.id)).not.toContain(check.id);
    expect(left.map((entry) => entry.id)).not.toContain(instruction.id);
    expect(left.map((entry) => entry.id)).toContain(other.id);
  });
});

describe('a machine and a general card', () => {
  async function machine(modelCode = 'RMMG') {
    const response = await createMachine(
      request({
        principal: inspector,
        method: 'POST',
        body: JSON.stringify({
          machineName: `Magellan ${modelCode}`,
          modelCode,
          serialNumber: '1001',
          templateIds: [],
        }),
      }),
      context(),
    );
    expect(response.status).toBe(201);
    return MachineDetailSchema.parse(response.jsonBody).machine;
  }

  it('gets the card’s quality check and instruction, whatever its model', async () => {
    const { card: cmm } = await card();
    const check = await published(cmm, 'quality', 'Quality check – Probe');
    const instruction = await published(cmm, 'assembly', 'Probe calibration');
    for (const modelCode of ['RMMG', 'IM']) {
      const made = await machine(modelCode);
      const added = await call(addMachineCheck, {
        who: inspector,
        id: made.id,
        body: { templateId: check.id },
      });
      expect(added.status).toBe(201);
      const detail = MachineDetailSchema.parse(added.jsonBody);
      expect(detail.checks.map((entry) => entry.templateId)).toEqual([check.id]);

      const bound = await call(addMachineAssembly, {
        who: inspector,
        id: made.id,
        body: { templateId: instruction.id },
      });
      expect(bound.status).toBe(201);
      // The machine's copy is of the machine's model.
      expect(MachineAssemblyDetailSchema.parse(bound.jsonBody).assembly).toMatchObject({
        templateId: instruction.id,
        modelCode,
      });
    }
  });

  it('gets them as it is made, when they are ticked', async () => {
    const { card: cmm } = await card();
    const check = await published(cmm, 'quality', 'Quality check – Probe');
    const instruction = await published(cmm, 'assembly', 'Probe calibration');
    const response = await createMachine(
      request({
        principal: inspector,
        method: 'POST',
        body: JSON.stringify({
          machineName: 'Magellan#9',
          modelCode: 'RMMG',
          serialNumber: '1009',
          templateIds: [check.id],
          assemblyTemplateIds: [instruction.id],
        }),
      }),
      context(),
    );
    expect(response.status).toBe(201);
    const detail = MachineDetailSchema.parse(response.jsonBody);
    expect(detail.checks.map((entry) => entry.templateId)).toEqual([check.id]);
    // The check's front page is the machine's, with its model.
    expect(detail.checks[0]?.modelCode).toBe('RMMG');
  });

  it('a general quality check is not started on its own: it is a machine’s', async () => {
    const { card: cmm } = await card();
    const check = await published(cmm, 'quality', 'Quality check – Probe');
    const response = await call(createInspection, {
      who: inspector,
      body: {
        templateId: check.id,
        front: {
          machineName: 'Magellan#1',
          serialNumber: '1001',
          participants: ['Sam'],
          date: '2026-12-01',
        },
      },
    });
    expect(response.status).toBe(400);
    expect(messageOf(response)).toBe('Add this quality check to a machine and do it there.');
  });
});
