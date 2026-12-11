/**
 * Documents stored when a machine template and its final inspection were one (kind `final`
 * without a parent) are split the first time the API reads them: lib/templateSplit.ts.
 */
import type * as AzureFunctions from '@azure/functions';
import type { HttpResponseInit } from '@azure/functions';
import {
  blobNames,
  CONTAINERS,
  InspectionSchema,
  newId,
  QualityCheckOrderSchema,
  TemplateDetailSchema,
  TemplateListSchema,
  TemplateSchema,
  type Template,
} from '@modig/shared';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { context, principal, request } from '../../test/requests';
import {
  draftTemplate,
  legacyTemplate,
  resetStorage,
  sampleInspection,
  storeLegacyTemplate,
  storeTemplate,
  useTestStorage,
  writeSettings,
} from '../../test/storage';
import { writeInspection } from '../lib/inspections';
import { listBlobNames, readJson, writeJson } from '../lib/storage';
import { holderIdOf, splitTemplate } from '../lib/templateSplit';
import { createInspection } from './inspections';
import { publishTemplate } from './template-revisions';
import { getQualityCheckOrder, getTemplate, listTemplates, saveTemplate } from './templates';

vi.mock('@azure/functions', async (importOriginal) => ({
  ...(await importOriginal<typeof AzureFunctions>()),
  app: { http: () => {} },
}));

const admin = principal('boss@modig.se', ['admin']);
const inspector = principal('sam.andersson@modig.se', ['inspector']);
const { templates, config } = CONTAINERS;

beforeAll(useTestStorage);
beforeEach(async () => {
  await resetStorage();
  await writeSettings();
});

const etagOf = (response: HttpResponseInit) => new Headers(response.headers).get('ETag')!;

async function list() {
  const response = await listTemplates(request({ principal: inspector }), context());
  expect(response.status).toBe(200);
  return TemplateListSchema.parse(response.jsonBody);
}

function get(id: string) {
  return getTemplate(request({ principal: admin, params: { id } }), context());
}

async function stored(id: string): Promise<Template | undefined> {
  return (await readJson(templates, blobNames.templateDraft(id), TemplateSchema))?.data;
}

/** A quality check as it was stored under an old document. */
async function legacyCheck(parent: Template, name: string): Promise<Template> {
  const check = draftTemplate({
    kind: 'quality',
    parentId: parent.id,
    name: `Quality check – ${name}`,
    modelCode: parent.modelCode,
    quality: { name, department: 'Quality' },
  });
  await storeTemplate(check, [1]);
  return check;
}

describe('an old template with a final inspection', () => {
  it('stays the final inspection, under a new machine template with its name, model, picture and quality checks', async () => {
    const old = legacyTemplate({ revision: 3, coverImageId: 'cover1' });
    await storeLegacyTemplate(old, [1, 2]);
    const frame = await legacyCheck(old, 'Frame');
    const preStart = await legacyCheck(old, 'Pre start up');
    await writeJson(config, blobNames.qualityCheckOrder(old.id), {
      order: [preStart.id, frame.id],
    });
    const holderId = holderIdOf(old.id);

    const summaries = await list();
    expect(summaries.map((summary) => summary.id).sort()).toEqual(
      [old.id, holderId, frame.id, preStart.id].sort(),
    );
    // The machine template: what the machine is called, never published, no checklist.
    expect(await stored(holderId)).toEqual({
      id: holderId,
      kind: 'machine',
      name: 'RigiMill MG',
      modelCode: 'RMMG',
      coverImageId: 'cover1',
      revision: 1,
      status: 'draft',
      sections: [],
      updatedAt: old.updatedAt,
      updatedBy: old.updatedBy,
    });
    // The final inspection: the same document, under it, without the picture.
    const { coverImageId: _picture, ...document } = old;
    expect(await stored(old.id)).toEqual({ ...document, parentId: holderId });
    expect(await listBlobNames(templates, `${old.id}/`)).toEqual([
      `${old.id}/draft.json`,
      `${old.id}/rev-1.json`,
      `${old.id}/rev-2.json`,
    ]);
    expect(summaries.find((summary) => summary.id === old.id)).toMatchObject({
      kind: 'final',
      parentId: holderId,
      name: 'Final inspection – RigiMill MG',
      publishedRevision: 2,
      draftRevision: 3,
      // Nothing about it has changed.
      hasUnpublishedChanges: false,
      coverImageId: 'cover1',
    });
    // Its quality checks, and their order, are the machine template's now.
    for (const check of [frame, preStart]) {
      expect((await stored(check.id))?.parentId).toBe(holderId);
    }
    expect(
      summaries
        .filter((summary) => summary.kind === 'quality')
        .sort((a, b) => a.position! - b.position!)
        .map((summary) => summary.id),
    ).toEqual([preStart.id, frame.id]);
    expect(
      await readJson(config, blobNames.qualityCheckOrder(old.id), QualityCheckOrderSchema),
    ).toBe(null);
    const order = await getQualityCheckOrder(
      request({ principal: inspector, params: { id: holderId } }),
      context(),
    );
    expect(order.jsonBody).toEqual({ order: [preStart.id, frame.id] });
    const none = await getQualityCheckOrder(
      request({ principal: inspector, params: { id: old.id } }),
      context(),
    );
    expect(none.status).toBe(404);
  });

  it('is split once: reading again, and at the same time, changes nothing more', async () => {
    const old = legacyTemplate({ revision: 2 });
    await storeLegacyTemplate(old, [1]);
    const check = await legacyCheck(old, 'Frame');
    const [first, second, detail] = await Promise.all([list(), list(), get(old.id)]);
    expect(first).toEqual(second);
    expect(first).toHaveLength(3);
    expect(detail.status).toBe(200);

    const after = await Promise.all([old.id, holderIdOf(old.id), check.id].map(stored));
    await splitTemplate(old.id);
    expect(await list()).toEqual(first);
    expect(await Promise.all([old.id, holderIdOf(old.id), check.id].map(stored))).toEqual(after);
    expect(etagOf(await get(old.id))).toBe(etagOf(detail));
  });

  it('is finished by the next read when it was interrupted halfway', async () => {
    const old = legacyTemplate({ revision: 2, coverImageId: 'cover1' });
    await storeLegacyTemplate(old, [1]);
    const moved = await legacyCheck(old, 'Frame');
    const left = await legacyCheck(old, 'Pre start up');
    await writeJson(config, blobNames.qualityCheckOrder(old.id), { order: [left.id, moved.id] });
    // The machine template was made and one quality check moved; then the run stopped.
    const holderId = holderIdOf(old.id);
    const holder = draftTemplate({
      id: holderId,
      kind: 'machine',
      name: 'RigiMill MG',
      coverImageId: 'cover1',
      sections: [],
    });
    await storeTemplate(holder);
    await storeTemplate({ ...moved, parentId: holderId }, [1]);

    const detail = TemplateDetailSchema.parse((await get(left.id)).jsonBody);
    expect(detail.draft.parentId).toBe(holderId);
    expect(await stored(holderId)).toEqual(holder);
    expect((await stored(old.id))?.parentId).toBe(holderId);
    expect((await stored(moved.id))?.parentId).toBe(holderId);
    const order = await readJson(
      config,
      blobNames.qualityCheckOrder(holderId),
      QualityCheckOrderSchema,
    );
    expect(order?.data).toEqual({ order: [left.id, moved.id] });
    expect(await list()).toHaveLength(4);
  });

  it('with only a checklist begun, never published, is split the same way', async () => {
    const old = legacyTemplate({ name: 'IM8', modelCode: 'IM' });
    await storeLegacyTemplate(old);
    const detail = TemplateDetailSchema.parse((await get(old.id)).jsonBody);
    expect(detail.draft).toMatchObject({
      kind: 'final',
      parentId: holderIdOf(old.id),
      name: 'IM8',
      sections: old.sections,
    });
    expect(detail.hasUnpublishedChanges).toBe(true);
    expect(await stored(holderIdOf(old.id))).toMatchObject({ kind: 'machine', name: 'IM8' });
  });

  it('keeps everything made from it working: inspections, saving, publishing', async () => {
    const old = legacyTemplate({ revision: 3, coverImageId: 'cover1' });
    await storeLegacyTemplate(old, [1, 2]);
    const earlier = sampleInspection({}, { ...old, status: 'published', revision: 1 });
    await writeInspection(earlier, {});

    // A new inspection of the same template id: its latest revision, the machine's picture.
    const started = await createInspection(
      request({
        principal: inspector,
        method: 'POST',
        body: JSON.stringify({
          templateId: old.id,
          front: {
            machineName: 'RigiMill MG #8',
            serialNumber: 'SN-1008',
            participants: ['Sam Andersson'],
            location: 'Kalmar, Sweden',
            date: '2026-12-11',
          },
        }),
      }),
      context(),
    );
    expect(started.status).toBe(201);
    const inspection = InspectionSchema.parse(started.jsonBody);
    expect(inspection).toMatchObject({
      templateId: old.id,
      templateRevision: 2,
      templateSnapshot: { name: 'Final inspection – RigiMill MG', sections: old.sections },
      front: { modelCode: 'RMMG', photoId: 'cover1' },
    });

    // Its draft is saved and published as revision 3, under the same id.
    const detail = await get(old.id);
    const { draft } = TemplateDetailSchema.parse(detail.jsonBody);
    const sections = [
      ...draft.sections,
      { id: newId(), title: 'Covers', items: [{ id: newId(), text: 'Covers fitted' }] },
    ];
    const saved = await saveTemplate(
      request({
        principal: admin,
        params: { id: old.id },
        body: JSON.stringify({ name: draft.name, modelCode: draft.modelCode, sections }),
        headers: { 'If-Match': etagOf(detail) },
      }),
      context(),
    );
    expect(saved.status).toBe(200);
    const published = await publishTemplate(
      request({
        principal: admin,
        method: 'POST',
        params: { id: old.id },
        body: JSON.stringify({ changeNote: 'Covers' }),
        headers: { 'If-Match': etagOf(saved) },
      }),
      context(),
    );
    expect(published.status).toBe(200);
    expect(
      TemplateDetailSchema.parse(published.jsonBody).revisions.map(({ revision }) => revision),
    ).toEqual([3, 2, 1]);
  });

  it('renamed since it was last published has that to publish: a final inspection’s name is its own', async () => {
    const old = legacyTemplate({ revision: 2 });
    await storeLegacyTemplate(old, [1]);
    await storeLegacyTemplate({ ...old, name: 'RigiMill MG, 2026' });
    const summary = (await list()).find(({ id }) => id === old.id);
    expect(summary).toMatchObject({
      name: 'RigiMill MG, 2026',
      publishedName: 'Final inspection – RigiMill MG',
      hasUnpublishedChanges: true,
    });
  });
});

describe('an old template without a final inspection', () => {
  it('is the machine template already: the same document, with its quality checks where they were', async () => {
    const old = legacyTemplate({
      name: 'Final inspection – IM8',
      modelCode: 'IM',
      coverImageId: 'cover2',
      sections: [],
    });
    await storeLegacyTemplate(old);
    const check = await legacyCheck(old, 'Frame');
    await writeJson(config, blobNames.qualityCheckOrder(old.id), { order: [check.id] });

    const summaries = await list();
    expect(summaries.map((summary) => summary.id).sort()).toEqual([old.id, check.id].sort());
    expect(await stored(old.id)).toEqual({ ...old, kind: 'machine', name: 'IM8' });
    expect(await stored(holderIdOf(old.id))).toBeUndefined();
    expect(await stored(check.id)).toEqual(check);
    const order = await getQualityCheckOrder(
      request({ principal: inspector, params: { id: old.id } }),
      context(),
    );
    expect(order.jsonBody).toEqual({ order: [check.id] });
  });
});

describe('templates stored the new way', () => {
  it('are left as they are', async () => {
    const inspection = draftTemplate({ revision: 2 });
    await storeTemplate(inspection, [1]);
    const before = await Promise.all([inspection.id, inspection.parentId!].map(stored));
    await list();
    await get(inspection.id);
    await splitTemplate(inspection.id);
    await splitTemplate(inspection.parentId!);
    expect(await Promise.all([inspection.id, inspection.parentId!].map(stored))).toEqual(before);
    expect(await list()).toHaveLength(2);
  });
});
