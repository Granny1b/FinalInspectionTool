import type * as AzureFunctions from '@azure/functions';
import type { HttpHandler, HttpResponseInit } from '@azure/functions';
import {
  ApiErrorSchema,
  blobNames,
  checklistIds,
  CONTAINERS,
  ImportTemplateResponseSchema,
  InspectionSchema,
  MAX_GUIDE_IMAGES,
  newId,
  SaveTemplateResponseSchema,
  templateExport,
  TemplateDetailSchema,
  TemplateListSchema,
  TemplateSchema,
  type ApiError,
  type GuideImage,
  type Role,
  type Template,
} from '@modig/shared';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { context, principal, request } from '../../test/requests';
import {
  draftTemplate,
  machineTemplate,
  MODELS,
  resetStorage,
  sampleInspection,
  storeTemplate,
  useTestStorage,
  withSpareLines,
  writeSettings,
} from '../../test/storage';
import { syncDeviations } from '../lib/deviations';
import { writeInspection } from '../lib/inspections';
import { clearRevisionCache, loadInsights } from '../lib/insights';
import { loadSettings } from '../lib/settings';
import { containerClient, readJson } from '../lib/storage';
import {
  createTemplate,
  deleteTemplate,
  getTemplate,
  importTemplate,
  listTemplates,
  saveTemplate,
} from './templates';

// Record the registrations instead of letting the package (in "test mode") warn about them.
const registrations = vi.hoisted((): unknown[][] => []);
vi.mock('@azure/functions', async (importOriginal) => ({
  ...(await importOriginal<typeof AzureFunctions>()),
  app: { http: (...args: unknown[]) => registrations.push(args) },
}));

const admin = principal('Boss@Modig.se', ['admin']);
const inspector = principal('sam.andersson@modig.se', ['inspector']);
const contributor = principal('elin.berg@modig.se', ['contributor']);

beforeAll(useTestStorage);
beforeEach(async () => {
  await resetStorage();
  await writeSettings();
});

const etagOf = (response: HttpResponseInit) => new Headers(response.headers).get('ETag');
const errorOf = (response: HttpResponseInit): ApiError => ApiErrorSchema.parse(response.jsonBody);

async function storedDraft(id: string) {
  return readJson(CONTAINERS.templates, blobNames.templateDraft(id), TemplateSchema);
}

/** The stored draft's JSON as it is in the blob, unparsed. */
async function rawDraft(id: string): Promise<Record<string, unknown>> {
  const blob = containerClient(CONTAINERS.templates).getBlobClient(blobNames.templateDraft(id));
  return JSON.parse((await blob.downloadToBuffer()).toString('utf8')) as Record<string, unknown>;
}

function create(body: unknown, who = admin) {
  return createTemplate(
    request({ principal: who, method: 'POST', body: JSON.stringify(body) }),
    context(),
  );
}

function get(id: string, who = admin) {
  return getTemplate(request({ principal: who, params: { id } }), context());
}

function put(id: string, body: unknown, ifMatch?: string | null, who = admin) {
  return saveTemplate(
    request({
      principal: who,
      params: { id },
      body: JSON.stringify(body),
      headers: ifMatch ? { 'If-Match': ifMatch } : {},
    }),
    context(),
  );
}

/** What the editor sends: the editable fields (the server ignores anything else). */
function editable({ name, modelCode, coverImageId, sections }: Template) {
  return { name, modelCode, coverImageId, sections };
}

describe('registration', () => {
  const registered = (name: string) => {
    const found = registrations.find(([registeredName]) => registeredName === name);
    return found?.[1] as { methods: string[]; route: string; handler: HttpHandler } | undefined;
  };

  it('registers one function per route, methods combined, SWA doing authentication', () => {
    expect(registrations).toEqual([
      [
        'templates',
        {
          methods: ['GET', 'POST'],
          authLevel: 'anonymous',
          route: 'templates',
          handler: expect.any(Function),
        },
      ],
      [
        'templateImport',
        {
          methods: ['POST'],
          authLevel: 'anonymous',
          route: 'templates/import',
          handler: importTemplate,
        },
      ],
      [
        'templateQualityCheckOrder',
        {
          methods: ['GET', 'PUT'],
          authLevel: 'anonymous',
          route: 'templates/{id}/quality-check-order',
          handler: expect.any(Function),
        },
      ],
      [
        'template',
        {
          methods: ['GET', 'PUT', 'DELETE'],
          authLevel: 'anonymous',
          route: 'templates/{id}',
          handler: expect.any(Function),
        },
      ],
    ]);
  });

  it('dispatches by method, each with its own role', async () => {
    const templates = registered('templates')!.handler;
    const template = registered('template')!.handler;
    const asInspector = (method: string) =>
      request({ principal: inspector, method, params: { id: newId() } });

    expect((await templates(asInspector('GET'), context())).status).toBe(200);
    expect((await templates(asInspector('POST'), context())).status).toBe(403);
    expect((await template(asInspector('GET'), context())).status).toBe(403);
    expect((await template(asInspector('PUT'), context())).status).toBe(403);
    expect((await template(asInspector('DELETE'), context())).status).toBe(403);
  });

  it('sends DELETE to the delete handler', async () => {
    const template = draftTemplate();
    const etag = await storeTemplate(template);
    const response = await registered('template')!.handler(
      request({
        principal: admin,
        method: 'DELETE',
        params: { id: template.id },
        headers: { 'If-Match': etag },
      }),
      context(),
    );
    expect(response.status).toBe(204);
  });
});

describe.each<[string, typeof listTemplates, Role]>([
  ['GET /api/templates', listTemplates, 'inspector'],
  ['POST /api/templates', createTemplate, 'contributor'],
  ['POST /api/templates/import', importTemplate, 'contributor'],
  ['GET /api/templates/{id}', getTemplate, 'contributor'],
  ['PUT /api/templates/{id}', saveTemplate, 'contributor'],
  ['DELETE /api/templates/{id}', deleteTemplate, 'admin'],
])('%s access', (_name, handler, role) => {
  it('401 without a client principal', async () => {
    expect((await handler(request({ params: { id: newId() } }), context())).status).toBe(401);
  });

  it(`403 without the ${role} role`, async () => {
    // The role just below it.
    const roles = role === 'admin' ? ['contributor'] : role === 'contributor' ? ['inspector'] : [];
    const req = request({ principal: principal('x@modig.se', roles), params: { id: newId() } });
    expect((await handler(req, context())).status).toBe(403);
  });
});

describe('GET /api/templates', () => {
  it('is empty when there are no templates', async () => {
    const response = await listTemplates(request({ principal: inspector }), context());
    expect(response).toMatchObject({ status: 200, jsonBody: [] });
  });

  it('summarises every template, sorted by name: machine templates and the documents under them', async () => {
    // Published as revision 2, draft unchanged since; the stored draft revision is stale.
    const mg = draftTemplate({ revision: 9 });
    await storeTemplate(mg, [1, 2]);
    // Published once, then edited.
    const mt = draftTemplate({ name: 'Final inspection – RigiMill MT', modelCode: 'RMMT' });
    await storeTemplate(mt, [1]);
    await storeTemplate({ ...mt, sections: [] });
    // A machine template with a picture and no documents yet.
    const im = machineTemplate({ name: 'IM8', modelCode: 'IM', coverImageId: 'cover1' });
    await storeTemplate(im);

    const response = await listTemplates(request({ principal: inspector }), context());
    expect(response.status).toBe(200);
    expect(TemplateListSchema.parse(response.jsonBody)).toEqual([
      expect.objectContaining({
        id: mg.id,
        kind: 'final',
        parentId: mg.parentId,
        name: 'Final inspection – RigiMill MG',
        publishedRevision: 2,
        publishedName: mg.name,
        publishedModelCode: 'RMMG',
        draftRevision: 3,
        hasUnpublishedChanges: false,
        itemCount: 3,
        sectionTitles: mg.sections.map((section) => section.title),
      }),
      expect.objectContaining({
        id: mt.id,
        kind: 'final',
        parentId: mt.parentId,
        publishedRevision: 1,
        draftRevision: 2,
        hasUnpublishedChanges: true,
        itemCount: 0,
        sectionTitles: [],
      }),
      // A machine template is never published and has no checklist of its own.
      {
        id: im.id,
        kind: 'machine',
        name: 'IM8',
        modelCode: 'IM',
        publishedRevision: null,
        publishedName: null,
        publishedModelCode: null,
        draftRevision: 1,
        hasUnpublishedChanges: false,
        itemCount: 0,
        coverImageId: 'cover1',
        updatedAt: im.updatedAt,
        updatedBy: im.updatedBy,
      },
      expect.objectContaining({ id: mg.parentId, kind: 'machine', name: 'RigiMill MG' }),
      expect.objectContaining({ id: mt.parentId, kind: 'machine', name: 'RigiMill MT' }),
    ]);
  });

  it('gives a final inspection and a quality check their machine template’s model and picture as they are now', async () => {
    const machine = machineTemplate({ modelCode: 'RMMT', coverImageId: 'cover2' });
    await storeTemplate(machine);
    // Saved, and published, when the machine template was for another model.
    const inspection = draftTemplate({ parentId: machine.id, modelCode: 'RMMG', revision: 2 });
    await storeTemplate(inspection, [1]);
    const check = draftTemplate({
      kind: 'quality',
      parentId: machine.id,
      name: 'Quality check – Frame',
      quality: { name: 'Frame', department: 'Quality' },
      modelCode: 'RMMG',
    });
    await storeTemplate(check);

    const list = TemplateListSchema.parse(
      (await listTemplates(request({ principal: inspector }), context())).jsonBody,
    );
    expect(list.find((summary) => summary.id === inspection.id)).toMatchObject({
      modelCode: 'RMMT',
      publishedModelCode: 'RMMT',
      coverImageId: 'cover2',
      hasUnpublishedChanges: false,
    });
    const listed = list.find((summary) => summary.id === check.id);
    expect(listed).toMatchObject({ modelCode: 'RMMT' });
    expect(listed).not.toHaveProperty('coverImageId');
    const detail = TemplateDetailSchema.parse((await get(inspection.id)).jsonBody);
    expect(detail.draft).toMatchObject({ modelCode: 'RMMT', coverImageId: 'cover2' });
    expect(detail.hasUnpublishedChanges).toBe(false);
  });

  it('leaves out a folder with revisions but no draft (an interrupted seed import)', async () => {
    const orphan = draftTemplate();
    await storeTemplate(orphan, [1]);
    await containerClient(CONTAINERS.templates).deleteBlob(blobNames.templateDraft(orphan.id));

    const response = await listTemplates(request({ principal: inspector }), context());
    expect(TemplateListSchema.parse(response.jsonBody).map((summary) => summary.id)).toEqual([
      orphan.parentId,
    ]);
  });
});

describe('POST /api/templates', () => {
  it('creates a machine template, which holds documents and has nothing to publish, and answers 201 with its ETag', async () => {
    const response = await create({ name: '  IM8 ', modelCode: 'IM' });
    expect(response.status).toBe(201);
    const { draft, revisions, hasUnpublishedChanges } = TemplateDetailSchema.parse(
      response.jsonBody,
    );
    expect(draft).toEqual({
      id: expect.any(String),
      kind: 'machine',
      name: 'IM8',
      modelCode: 'IM',
      revision: 1,
      status: 'draft',
      sections: [],
      updatedAt: expect.any(String),
      updatedBy: 'boss@modig.se',
    });
    expect(revisions).toEqual([]);
    expect(hasUnpublishedChanges).toBe(false);

    const stored = await storedDraft(draft.id);
    expect(stored).toEqual({ data: draft, etag: etagOf(response) });
  });

  it.each([
    ['no name', { modelCode: 'IM' }],
    ['a blank name', { name: '   ', modelCode: 'IM' }],
    ['a malformed model code', { name: 'X', modelCode: 'RM MG' }],
  ])('400 for %s', async (_case, body) => {
    const response = await create(body);
    expect(response.status).toBe(400);
    expect(errorOf(response).error).toBe('bad_request');
  });

  it('400 for a body that is not JSON', async () => {
    const req = request({ principal: admin, method: 'POST', body: '{"name":' });
    expect((await createTemplate(req, context())).status).toBe(400);
  });

  it('400 for a model that is not in the settings', async () => {
    const response = await create({ name: 'Final inspection – HHV3', modelCode: 'HHVSingle' });
    expect(response.status).toBe(400);
    expect(errorOf(response).message).toBe('Unknown machine model "HHVSingle".');
  });

  it('409 when another template already uses the model (one template per model)', async () => {
    await storeTemplate(machineTemplate({ name: 'RigiMill MG', modelCode: 'RMMG' }));
    const response = await create({ name: 'Another RigiMill MG', modelCode: 'RMMG' });
    expect(response.status).toBe(409);
    // The model's name, as the editor shows it, not its code.
    expect(errorOf(response)).toEqual({
      error: 'conflict',
      message:
        '"RigiMill MG" is already the template for RigiMill MG: ' +
        'there is one template per machine model.',
    });
  });

  describe('with a new machine model', () => {
    const newModel = { code: 'HMC800', name: 'HMC 800' };

    it('adds the model to the settings, then creates the template for it', async () => {
      const response = await create({
        name: 'Final inspection – HMC 800',
        modelCode: 'HMC800',
        newModel,
      });
      expect(response.status).toBe(201);
      const { draft } = TemplateDetailSchema.parse(response.jsonBody);
      expect(draft).toMatchObject({ modelCode: 'HMC800', revision: 1, sections: [] });
      expect(await storedDraft(draft.id)).toMatchObject({ data: draft });
      const settings = await loadSettings();
      expect(settings?.machineModels).toEqual([...MODELS, newModel]);
      expect(settings?.updatedBy).toBe('boss@modig.se');
    });

    it.each([
      [
        'its code',
        { code: 'rmmg', name: 'RigiMill MG 2' },
        'RMMG is already the code of RigiMill MG.',
      ],
      [
        'its name',
        { code: 'IM9', name: 'im8' },
        'There is already a machine model called IM8 (IM).',
      ],
    ])('409 when the settings already have %s, changing nothing', async (_case, model, message) => {
      const response = await create({ name: 'X', modelCode: model.code, newModel: model });
      expect(response.status).toBe(409);
      expect(errorOf(response)).toEqual({ error: 'conflict', message });
      expect((await loadSettings())?.machineModels).toEqual(MODELS);
      expect(
        TemplateListSchema.parse(
          (await listTemplates(request({ principal: admin }), context())).jsonBody,
        ),
      ).toEqual([]);
    });

    it('409 when a template already uses the code, though the settings do not have it', async () => {
      await storeTemplate(draftTemplate({ name: 'Old HMC', modelCode: 'HMC800' }));
      const response = await create({ name: 'X', modelCode: 'HMC800', newModel });
      expect(response.status).toBe(409);
      expect(errorOf(response).message).toBe('"Old HMC" already uses the model code HMC800.');
      // Whatever the case: "hmc800" would be a second HMC800 to people.
      const lower = { code: 'hmc800', name: 'HMC 800' };
      const other = await create({ name: 'X', modelCode: 'hmc800', newModel: lower });
      expect(other.status).toBe(409);
      expect(errorOf(other).message).toBe('"Old HMC" already uses the model code HMC800.');
      expect((await loadSettings())?.machineModels).toEqual(MODELS);
    });

    it("400 when the new model's code is not the template's", async () => {
      const response = await create({ name: 'X', modelCode: 'IM', newModel });
      expect(response.status).toBe(400);
      expect((await loadSettings())?.machineModels).toEqual(MODELS);
    });

    it('409 before the seed has created the settings', async () => {
      await resetStorage();
      const response = await create({ name: 'X', modelCode: 'HMC800', newModel });
      expect(response.status).toBe(409);
      expect(errorOf(response).message).toMatch(/run the seed/);
    });
  });
});

describe('POST /api/templates/import', () => {
  const EXPORTED_AT = '2026-11-04T08:00:00.000Z';

  function importFile(body: unknown, who = admin) {
    return importTemplate(
      request({ principal: who, method: 'POST', body: JSON.stringify(body) }),
      context(),
    );
  }

  /** Stores an image blob, as an upload would. */
  async function storeImage(): Promise<string> {
    const imageId = newId();
    await containerClient(CONTAINERS.images)
      .getBlockBlobClient(blobNames.image(imageId))
      .upload('jpeg', 4);
    return imageId;
  }

  const guideImage = (imageId: string, renderedImageId?: string): GuideImage => ({
    imageId,
    annotations: [],
    ...(renderedImageId && { renderedImageId }),
    verdict: 'good',
  });

  /** An exported template from somewhere else: ids nobody here uses. */
  function exported(overrides: Partial<Template> = {}) {
    const source = draftTemplate(overrides);
    return { source, file: templateExport(source, 'RigiMill MG', EXPORTED_AT) };
  }

  /** The first final inspection of an imported machine template, as it is stored. */
  async function firstInspection(imported: { finalInspectionId?: string | undefined }) {
    expect(imported.finalInspectionId).toEqual(expect.any(String));
    const stored = await storedDraft(imported.finalInspectionId!);
    expect(stored).not.toBeNull();
    return stored!.data;
  }

  it('creates a machine template with the file’s checklist, ids kept, as its first final inspection', async () => {
    const { source, file } = exported();
    const response = await importFile({ name: ' Imported ', modelCode: 'IM', file });
    expect(response.status).toBe(201);
    const imported = ImportTemplateResponseSchema.parse(response.jsonBody);
    expect(imported).toEqual({
      draft: {
        id: expect.any(String),
        kind: 'machine',
        name: 'Imported',
        modelCode: 'IM',
        revision: 1,
        status: 'draft',
        sections: [],
        updatedAt: expect.any(String),
        updatedBy: 'boss@modig.se',
      },
      revisions: [],
      hasUnpublishedChanges: false,
      droppedImages: 0,
      finalInspectionId: expect.any(String),
    });
    expect(imported.draft.id).not.toBe(source.id);
    expect(await storedDraft(imported.draft.id)).toEqual({
      data: imported.draft,
      etag: etagOf(response),
    });
    // A draft under the new machine template, named after it, for an admin to publish.
    expect(await firstInspection(imported)).toEqual({
      id: imported.finalInspectionId,
      kind: 'final',
      parentId: imported.draft.id,
      name: 'Imported',
      modelCode: 'IM',
      revision: 1,
      status: 'draft',
      sections: source.sections,
      updatedAt: expect.any(String),
      updatedBy: 'boss@modig.se',
    });
    const list = TemplateListSchema.parse(
      (await listTemplates(request({ principal: admin }), context())).jsonBody,
    );
    // Both under the one name, so in either order.
    expect(list.map((summary) => [summary.kind, summary.hasUnpublishedChanges]).sort()).toEqual([
      ['final', true],
      ['machine', false],
    ]);
  });

  it('imports a file exported before spare lines were removed, without them', async () => {
    const { source, file } = exported();
    const old = { ...file, template: withSpareLines(file.template) };
    expect(old.template.sections[0]).toHaveProperty('spareRows');
    const response = await importFile({ name: 'Old file', modelCode: 'IM', file: old });
    expect(response.status).toBe(201);
    const draft = await firstInspection(ImportTemplateResponseSchema.parse(response.jsonBody));
    expect(draft.sections).toEqual(source.sections);
    const raw = await rawDraft(draft.id);
    expect(raw).not.toHaveProperty('printSettings');
    expect(raw.sections).toEqual(source.sections);
  });

  it('gives every section and row a new id when any of them is in use, in a draft or a revision', async () => {
    const { source, file } = exported();
    // An old revision used one of the rows; the draft has moved on without it.
    const inUse = draftTemplate({ modelCode: 'RMMT', sections: [source.sections[1]!] });
    await storeTemplate(inUse, [1]);
    await storeTemplate({ ...inUse, sections: [] });

    const response = await importFile({ name: 'Copy', modelCode: 'IM', file });
    expect(response.status).toBe(201);
    const draft = await firstInspection(ImportTemplateResponseSchema.parse(response.jsonBody));
    const ids = checklistIds(draft.sections);
    expect(ids).toHaveLength(5);
    expect(ids.filter((id) => checklistIds(source.sections).includes(id))).toEqual([]);
    // Only the ids change.
    const stripped = (sections: Template['sections']) =>
      sections.map(({ id: _s, items, ...section }) => ({
        ...section,
        items: items.map(({ id: _i, ...item }) => item),
      }));
    expect(stripped(draft.sections)).toEqual(stripped(source.sections));
  });

  it('keeps the images stored here and leaves out the others, counting them', async () => {
    const [cover, photo, marked] = [await storeImage(), await storeImage(), await storeImage()];
    const missing = newId();
    const { source } = exported({ coverImageId: cover });
    const [section, other] = source.sections;
    const [first, second] = section!.items;
    const sections = [
      {
        ...section!,
        items: [
          { ...first!, guide: { images: [guideImage(photo, marked), guideImage(missing)] } },
          { ...second!, guide: { images: [guideImage(photo, newId())] } },
        ],
      },
      other!,
    ];
    const file = templateExport({ ...source, sections }, undefined, EXPORTED_AT);

    const kept = ImportTemplateResponseSchema.parse(
      (await importFile({ name: 'Here', modelCode: 'IM', file })).jsonBody,
    );
    expect(kept.droppedImages).toBe(2);
    // The picture is the machine template's; the checklist its first final inspection's.
    expect(kept.draft.coverImageId).toBe(cover);
    const inspection = await firstInspection(kept);
    expect(inspection).not.toHaveProperty('coverImageId');
    expect(inspection.sections[0]!.items.map((item) => item.guide)).toEqual([
      { images: [guideImage(photo, marked)] },
      { images: [guideImage(photo)] },
    ]);

    // From another installation, whose cover photo doesn't exist here.
    const elsewhere = templateExport({ ...source, coverImageId: newId() }, undefined, EXPORTED_AT);
    const bare = ImportTemplateResponseSchema.parse(
      (await importFile({ name: 'Elsewhere', modelCode: 'RMMT', file: elsewhere })).jsonBody,
    );
    expect(bare.droppedImages).toBe(1);
    expect(bare.draft.coverImageId).toBeUndefined();
    expect(await storedDraft(bare.draft.id)).toMatchObject({ data: bare.draft });
  });

  it('adds a new machine model to the settings', async () => {
    const { file } = exported();
    const newModel = { code: 'HMC800', name: 'HMC 800' };
    const response = await importFile({ name: 'HMC', modelCode: 'HMC800', newModel, file });
    expect(response.status).toBe(201);
    expect((await loadSettings())?.machineModels).toEqual([...MODELS, newModel]);
  });

  it.each([
    ['not a template file', (file: object) => ({ ...file, format: 'something-else' })],
    ['a newer file version', (file: object) => ({ ...file, version: 2 })],
    [
      'a template without a checklist',
      (file: { template: object }) => ({
        ...file,
        template: { ...file.template, sections: undefined },
      }),
    ],
  ])('400 for %s', async (_case, change) => {
    const { file } = exported();
    const response = await importFile({ name: 'X', modelCode: 'IM', file: change(file) });
    expect(response.status).toBe(400);
    expect(errorOf(response).error).toBe('bad_request');
  });

  it('400 for a file whose sections or rows share ids, writing nothing', async () => {
    const { source } = exported();
    const [one, two] = source.sections;
    const file = templateExport(
      { ...source, sections: [one!, { ...two!, items: [one!.items[0]!] }] },
      undefined,
      EXPORTED_AT,
    );
    const response = await importFile({ name: 'X', modelCode: 'IM', file });
    expect(response.status).toBe(400);
    expect(errorOf(response).message).toMatch(/needs its own id/);
    expect((await listTemplates(request({ principal: admin }), context())).jsonBody).toEqual([]);
  });

  it('checks the model like creating a template, adding no model when refused', async () => {
    await storeTemplate(machineTemplate({ modelCode: 'RMMG' }));
    const { file } = exported();
    expect((await importFile({ name: 'X', modelCode: 'RMMG', file })).status).toBe(409);
    expect((await importFile({ name: 'X', modelCode: 'NOPE', file })).status).toBe(400);
    const taken = await importFile({
      name: 'X',
      modelCode: 'IM9',
      newModel: { code: 'IM9', name: 'IM8' },
      file,
    });
    expect(taken.status).toBe(409);
    expect((await loadSettings())?.machineModels).toEqual(MODELS);
  });

  describe('as a final inspection of a machine template (its Final inspections tab)', () => {
    async function storedMachine(overrides: Partial<Template> = {}) {
      const machine = machineTemplate({ name: 'Mill-Ex', modelCode: 'IM', ...overrides });
      await storeTemplate(machine);
      return machine;
    }

    it('makes a new draft under the machine template, with the chosen name and its model and picture', async () => {
      const coverImageId = await storeImage();
      const machine = await storedMachine({ coverImageId });
      const { source, file } = exported({ name: 'From elsewhere', coverImageId: newId() });

      // A contributor writes final inspections; no machine template is made here.
      const response = await importFile(
        { kind: 'final', parentId: machine.id, name: ' Start-up ', file },
        contributor,
      );
      expect(response.status).toBe(201);
      const imported = ImportTemplateResponseSchema.parse(response.jsonBody);
      expect(imported).toEqual({
        draft: {
          id: expect.any(String),
          kind: 'final',
          parentId: machine.id,
          name: 'Start-up',
          modelCode: 'IM',
          // The machine template's; the file's is not taken, nor counted as left out.
          coverImageId,
          revision: 1,
          status: 'draft',
          sections: source.sections,
          updatedAt: expect.any(String),
          updatedBy: 'elin.berg@modig.se',
        },
        revisions: [],
        hasUnpublishedChanges: true,
        droppedImages: 0,
      });
      // Stored without the picture: that stays the machine template's to change.
      const stored = await storedDraft(imported.draft.id);
      expect(stored?.etag).toBe(etagOf(response));
      expect(stored?.data).not.toHaveProperty('coverImageId');
      expect((await storedDraft(machine.id))?.data).toEqual(machine);
    });

    it('adds another one each time: a machine template has as many final inspections as are imported', async () => {
      const machine = await storedMachine();
      const first = exported();
      const second = exported();
      for (const [name, { file }] of [
        ['Mechanical', first],
        ['Start-up', second],
      ] as const) {
        const response = await importFile({ kind: 'final', parentId: machine.id, name, file });
        expect(response.status).toBe(201);
      }
      const list = TemplateListSchema.parse(
        (await listTemplates(request({ principal: admin }), context())).jsonBody,
      );
      expect(
        list
          .filter((summary) => summary.kind === 'final')
          .map((summary) => [summary.name, summary.parentId, summary.sectionTitles]),
      ).toEqual([
        ['Mechanical', machine.id, first.source.sections.map((section) => section.title)],
        ['Start-up', machine.id, second.source.sections.map((section) => section.title)],
      ]);
    });

    it('keeps the file’s ids when they are free, and gives new ones when a template uses any', async () => {
      const machine = await storedMachine();
      // Another final inspection's export: its rows are that final inspection's checkpoints.
      const other = draftTemplate({ parentId: machine.id, modelCode: 'IM' });
      await storeTemplate(other);
      const theirs = templateExport(other, undefined, EXPORTED_AT);
      const { draft } = ImportTemplateResponseSchema.parse(
        (await importFile({ kind: 'final', parentId: machine.id, name: 'Copy', file: theirs }))
          .jsonBody,
      );
      expect(draft.sections.map((section) => section.title)).toEqual(
        other.sections.map((section) => section.title),
      );
      const ids = checklistIds(draft.sections);
      expect(ids.filter((id) => checklistIds(other.sections).includes(id))).toEqual([]);

      const { source, file } = exported();
      const kept = ImportTemplateResponseSchema.parse(
        (await importFile({ kind: 'final', parentId: machine.id, name: 'New', file })).jsonBody,
      );
      expect(kept.draft.sections).toEqual(source.sections);
    });

    it('leaves out the guide images that are not stored here, counting them', async () => {
      const machine = await storedMachine();
      const photo = await storeImage();
      const { source } = exported();
      const [section, other] = source.sections;
      const [first, second] = section!.items;
      const sections = [
        {
          ...section!,
          items: [
            { ...first!, guide: { images: [guideImage(photo), guideImage(newId())] } },
            second!,
          ],
        },
        other!,
      ];
      const file = templateExport({ ...source, sections }, undefined, EXPORTED_AT);
      const imported = ImportTemplateResponseSchema.parse(
        (await importFile({ kind: 'final', parentId: machine.id, name: 'Guides', file })).jsonBody,
      );
      expect(imported.droppedImages).toBe(1);
      expect(imported.draft.sections[0]!.items[0]!.guide).toEqual({ images: [guideImage(photo)] });
    });

    it('400 without a name, or under another document; 404 for no machine template; 403 for an inspector', async () => {
      const machine = await storedMachine();
      const { file } = exported();
      const body = { kind: 'final', parentId: machine.id, name: 'Start-up', file };
      expect((await importFile({ ...body, name: ' ' })).status).toBe(400);
      expect((await importFile({ ...body, parentId: newId() })).status).toBe(404);
      const inspection = draftTemplate({ parentId: machine.id, modelCode: 'IM' });
      await storeTemplate(inspection);
      const nested = await importFile({ ...body, parentId: inspection.id });
      expect(nested.status).toBe(400);
      expect(errorOf(nested).message).toMatch(/under a machine template/);
      expect((await importFile(body, inspector)).status).toBe(403);
      const list = TemplateListSchema.parse(
        (await listTemplates(request({ principal: admin }), context())).jsonBody,
      );
      expect(list.map((summary) => summary.id).sort()).toEqual([machine.id, inspection.id].sort());
    });
  });
});

describe('POST /api/templates with kind final', () => {
  it('creates an empty final inspection under the machine template, for its model, as a contributor may', async () => {
    const machine = machineTemplate({ modelCode: 'RMMT', coverImageId: 'cover3' });
    await storeTemplate(machine);
    const response = await create(
      { kind: 'final', parentId: machine.id, name: ' Start-up ' },
      contributor,
    );
    expect(response.status).toBe(201);
    const detail = TemplateDetailSchema.parse(response.jsonBody);
    expect(detail).toEqual({
      draft: {
        id: expect.any(String),
        kind: 'final',
        parentId: machine.id,
        name: 'Start-up',
        modelCode: 'RMMT',
        coverImageId: 'cover3',
        revision: 1,
        status: 'draft',
        sections: [],
        updatedAt: expect.any(String),
        updatedBy: 'elin.berg@modig.se',
      },
      revisions: [],
      hasUnpublishedChanges: true,
    });
    expect((await storedDraft(detail.draft.id))?.etag).toBe(etagOf(response));
    // Any number of them, under one name or several.
    expect((await create({ kind: 'final', parentId: machine.id, name: 'Start-up' })).status).toBe(
      201,
    );
  });

  it('400 without a name or under another document, 404 for no machine template, 403 for an inspector', async () => {
    const machine = machineTemplate();
    await storeTemplate(machine);
    const body = { kind: 'final', parentId: machine.id, name: 'Start-up' };
    expect((await create({ ...body, name: '  ' })).status).toBe(400);
    expect((await create({ ...body, parentId: newId() })).status).toBe(404);
    const inspection = draftTemplate({ parentId: machine.id });
    await storeTemplate(inspection);
    const nested = await create({ ...body, parentId: inspection.id });
    expect(nested.status).toBe(400);
    expect(errorOf(nested).message).toMatch(/under a machine template/);
    expect((await create(body, inspector)).status).toBe(403);
  });
});

describe('DELETE /api/templates/{id}', () => {
  function remove(id: string, ifMatch?: string | null, who = admin) {
    return deleteTemplate(
      request({
        principal: who,
        method: 'DELETE',
        params: { id },
        headers: ifMatch ? { 'If-Match': ifMatch } : {},
      }),
      context(),
    );
  }

  async function blobsOf(id: string): Promise<string[]> {
    const names: string[] = [];
    for await (const blob of containerClient(CONTAINERS.templates).listBlobsFlat({
      prefix: `${id}/`,
    })) {
      names.push(blob.name);
    }
    return names;
  }

  it('deletes the draft and every revision, and keeps inspections and images', async () => {
    const coverImageId = newId();
    await containerClient(CONTAINERS.images)
      .getBlockBlobClient(blobNames.image(coverImageId))
      .upload('jpeg', 4);
    const machine = machineTemplate({ coverImageId });
    const machineEtag = await storeTemplate(machine);
    const template = draftTemplate({ parentId: machine.id, revision: 3 });
    await storeTemplate(template, [1, 2]);
    const other = draftTemplate({ parentId: machine.id, name: 'Start-up' });
    await storeTemplate(other);
    const check = draftTemplate({ kind: 'quality', parentId: machine.id, name: 'Frame' });
    await storeTemplate(check, [1]);
    const inspection = sampleInspection({}, { ...template, status: 'published', revision: 2 });
    await writeInspection(inspection, {});

    // A machine template goes with everything it holds.
    const response = await remove(machine.id, machineEtag);
    expect(response).toMatchObject({ status: 204 });
    expect(response.jsonBody).toBeUndefined();
    for (const { id } of [machine, template, other, check]) {
      expect(await blobsOf(id)).toEqual([]);
      expect((await get(id)).status).toBe(404);
    }
    expect((await listTemplates(request({ principal: admin }), context())).jsonBody).toEqual([]);

    const kept = await readJson(
      CONTAINERS.inspections,
      blobNames.inspection(inspection.id),
      InspectionSchema,
    );
    expect(kept?.data).toEqual(inspection);
    expect(
      await containerClient(CONTAINERS.images)
        .getBlobClient(blobNames.image(coverImageId))
        .exists(),
    ).toBe(true);
  });

  it('deletes one final inspection on its own, leaving its machine template and the others', async () => {
    const machine = machineTemplate();
    await storeTemplate(machine);
    const template = draftTemplate({ parentId: machine.id, revision: 3 });
    const etag = await storeTemplate(template, [1, 2]);
    const other = draftTemplate({ parentId: machine.id, name: 'Start-up' });
    await storeTemplate(other, [1]);
    const inspection = sampleInspection({}, { ...template, status: 'published', revision: 2 });
    await writeInspection(inspection, {});

    expect((await remove(template.id, etag)).status).toBe(204);
    expect(await blobsOf(template.id)).toEqual([]);
    expect((await get(template.id)).status).toBe(404);
    expect(await blobsOf(machine.id)).toHaveLength(1);
    expect(await blobsOf(other.id)).toHaveLength(2);
    const list = TemplateListSchema.parse(
      (await listTemplates(request({ principal: admin }), context())).jsonBody,
    );
    expect(list.map((summary) => summary.id).sort()).toEqual([machine.id, other.id].sort());
    // What was inspected with it stays as it was.
    const kept = await readJson(
      CONTAINERS.inspections,
      blobNames.inspection(inspection.id),
      InspectionSchema,
    );
    expect(kept?.data).toEqual(inspection);
  });

  it('keeps the deviations in Insights, as they were last inspected', async () => {
    clearRevisionCache();
    const template = draftTemplate({ revision: 2 });
    const etag = await storeTemplate(template, [1]);
    const [row] = template.sections[0]!.items;
    const inspection = sampleInspection(
      { state: 'finalised', results: { [row!.id]: { status: 'NOK', severity: 'major' } } },
      { ...template, status: 'published', revision: 1 },
    );
    await writeInspection(inspection, {});
    await syncDeviations(inspection);

    expect((await remove(template.id, etag)).status).toBe(204);
    clearRevisionCache();
    const insights = await loadInsights({ includeInProgress: false }, context());
    expect(insights.inspections.finalised).toBe(1);
    expect(insights.deviations).toBe(1);
    expect(insights.bySeverity.major).toBe(1);
    expect(insights.topCheckpoints).toEqual([
      expect.objectContaining({
        itemId: row!.id,
        ref: '1.a',
        text: row!.text,
        sectionTitle: 'Loading area',
        removed: true,
        failed: 1,
        inspections: 1,
      }),
    ]);
  });

  it('frees its ids: its exported file imports again with the same sections and rows', async () => {
    const template = draftTemplate({ revision: 2 });
    const etag = await storeTemplate(template, [1]);
    const file = templateExport(template, 'RigiMill MG', '2026-11-04T08:00:00.000Z');
    expect((await remove(template.id, etag)).status).toBe(204);

    const response = await importTemplate(
      request({
        principal: admin,
        method: 'POST',
        body: JSON.stringify({ kind: 'final', parentId: template.parentId, name: 'Again', file }),
      }),
      context(),
    );
    expect(response.status).toBe(201);
    const { draft } = ImportTemplateResponseSchema.parse(response.jsonBody);
    expect(draft.id).not.toBe(template.id);
    // KPIs follow a row by its id, so the re-imported rows carry on their history.
    expect(checklistIds(draft.sections)).toEqual(checklistIds(template.sections));

    // A deleted machine template frees its model, too.
    const machine = await storedDraft(template.parentId!);
    expect((await create({ name: 'Second', modelCode: 'RMMG' })).status).toBe(409);
    expect((await remove(template.parentId!, machine!.etag)).status).toBe(204);
    expect((await create({ name: 'Second', modelCode: 'RMMG' })).status).toBe(201);
  });

  it('400 without If-Match, and with "*"', async () => {
    const template = draftTemplate();
    await storeTemplate(template);
    for (const ifMatch of [null, '*']) {
      expect((await remove(template.id, ifMatch)).status).toBe(400);
    }
    expect(await blobsOf(template.id)).toHaveLength(1);
  });

  it('412 for an outdated ETag, deleting nothing', async () => {
    const template = draftTemplate();
    const etag = await storeTemplate(template, [1]);
    const saved = await put(template.id, { ...editable(template), name: 'Newer' }, etag);
    expect(saved.status).toBe(200);

    const response = await remove(template.id, etag);
    expect(response.status).toBe(412);
    expect(errorOf(response).error).toBe('precondition_failed');
    expect(await blobsOf(template.id)).toHaveLength(2);
  });

  it('400 for a malformed id, 404 for an unknown template', async () => {
    expect((await remove('../config', '"0x1"')).status).toBe(400);
    expect((await remove(newId(), '"0x1"')).status).toBe(404);
  });

  it('403 for an inspector and for a contributor', async () => {
    const template = draftTemplate();
    const etag = await storeTemplate(template);
    expect((await remove(template.id, etag, inspector)).status).toBe(403);
    expect((await remove(template.id, etag, contributor)).status).toBe(403);
    expect(await blobsOf(template.id)).toHaveLength(1);
  });
});

describe('what a contributor may write', () => {
  const quality = (parentId: string) => ({ kind: 'quality', parentId, name: 'Pre start up' });
  const assembly = { kind: 'assembly', name: 'RMMG build', modelCode: 'RMMG' };

  it('makes final inspections, quality checks and assembly instructions, not machine templates or models', async () => {
    const machine = machineTemplate();
    await storeTemplate(machine);
    expect((await create(quality(machine.id), contributor)).status).toBe(201);
    expect(
      (await create({ kind: 'final', parentId: machine.id, name: 'Start-up' }, contributor)).status,
    ).toBe(201);
    expect((await create(assembly, contributor)).status).toBe(201);

    for (const body of [
      { name: 'RigiMill HG', modelCode: 'RMHG' },
      { kind: 'machine', name: 'RigiMill HG', modelCode: 'RMHG' },
    ]) {
      const template = await create(body, contributor);
      expect(template.status).toBe(403);
      expect(errorOf(template).message).toBe('Only an admin can make a machine template.');
    }
    const newModel = { code: 'NEW1', name: 'New One' };
    const withModel = await create({ ...assembly, modelCode: 'NEW1', newModel }, contributor);
    expect(withModel.status).toBe(403);
    expect(errorOf(withModel).message).toBe('Only an admin can add a machine model.');
    expect((await loadSettings())?.machineModels).toEqual(MODELS);
  });

  it('reads and saves a final inspection, its name too; a machine template is an admin’s to change', async () => {
    const machine = machineTemplate();
    const machineEtag = await storeTemplate(machine);
    const template = draftTemplate({ parentId: machine.id });
    const etag = await storeTemplate(template);
    expect((await get(template.id, contributor)).status).toBe(200);
    expect((await get(machine.id, contributor)).status).toBe(200);

    const sections = [
      ...template.sections,
      { id: newId(), title: 'Gantry', items: [{ id: newId(), text: 'Covers - Intact' }] },
    ];
    const saved = await put(
      template.id,
      { ...editable(template), name: 'Mechanical', sections },
      etag,
      contributor,
    );
    expect(saved.status).toBe(200);
    expect((await storedDraft(template.id))?.data).toMatchObject({
      name: 'Mechanical',
      sections,
      updatedBy: 'elin.berg@modig.se',
    });

    for (const change of [{ name: 'Renamed' }, { modelCode: 'RMMT' }, { coverImageId: newId() }]) {
      const refused = await put(
        machine.id,
        { ...editable(machine), ...change },
        machineEtag,
        contributor,
      );
      expect(refused.status).toBe(403);
      expect(errorOf(refused).message).toBe('Only an admin can change a machine template.');
    }
    expect((await storedDraft(machine.id))?.data).toEqual(machine);
    // An admin can.
    expect(
      (await put(machine.id, { ...editable(machine), name: 'Renamed' }, machineEtag)).status,
    ).toBe(200);
  });

  it('renames its own documents: a quality check and an assembly instruction', async () => {
    const instruction = draftTemplate({ kind: 'assembly', name: 'RMMG build' });
    const etag = await storeTemplate(instruction);
    const saved = await put(
      instruction.id,
      { ...editable(instruction), name: 'RMMG build, 24 tools' },
      etag,
      contributor,
    );
    expect(saved.status).toBe(200);
    expect((await storedDraft(instruction.id))?.data.name).toBe('RMMG build, 24 tools');
  });
});

describe('GET /api/templates/{id}', () => {
  it('returns the draft, its revision history (newest first) and its ETag', async () => {
    const template = draftTemplate({ revision: 3 });
    const etag = await storeTemplate(template, [1, 2]);

    const response = await get(template.id);
    expect(response.status).toBe(200);
    expect(etagOf(response)).toBe(etag);
    const detail = TemplateDetailSchema.parse(response.jsonBody);
    expect(detail.draft).toEqual(template);
    expect(detail.revisions).toEqual([
      {
        revision: 2,
        publishedAt: template.updatedAt,
        publishedBy: 'publisher@modig.se',
        changeNote: 'Revision 2',
      },
      {
        revision: 1,
        publishedAt: template.updatedAt,
        publishedBy: 'publisher@modig.se',
        changeNote: 'Revision 1',
      },
    ]);
    expect(detail.hasUnpublishedChanges).toBe(false);
  });

  it('reads a template stored before spare lines were removed, without them', async () => {
    const template = draftTemplate({ revision: 3 });
    // Its draft and both revisions as an earlier version stored them.
    await storeTemplate(withSpareLines(template), [1, 2]);
    const detail = TemplateDetailSchema.parse((await get(template.id)).jsonBody);
    expect(detail.draft).toEqual(template);
    expect(detail.hasUnpublishedChanges).toBe(false);
  });

  it('normalises a stale draft revision to latest published + 1', async () => {
    const template = draftTemplate({ revision: 7, status: 'published' });
    await storeTemplate(template, [1, 2]);
    const { draft } = TemplateDetailSchema.parse((await get(template.id)).jsonBody);
    expect(draft).toMatchObject({ revision: 3, status: 'draft' });
  });

  it('400 for a malformed id, 404 for an unknown one', async () => {
    const malformed = await get('../config/settings');
    expect(malformed.status).toBe(400);
    const unknown = await get(newId());
    expect(unknown.status).toBe(404);
    expect(errorOf(unknown).error).toBe('not_found');
  });
});

describe('PUT /api/templates/{id}', () => {
  async function seeded() {
    const template = draftTemplate({ revision: 3 });
    const etag = await storeTemplate(template, [1, 2]);
    return { template, etag };
  }

  it('saves the editable fields and owns everything else', async () => {
    const { template, etag } = await seeded();
    const sections = [
      ...template.sections,
      { id: newId(), title: 'Gantry', items: [{ id: newId(), text: 'Covers - Intact' }] },
    ];
    const response = await put(
      template.id,
      {
        ...template,
        name: 'Renamed',
        sections,
        // Server-owned: all ignored.
        id: newId(),
        revision: 42,
        status: 'published',
        updatedAt: '2000-01-01T00:00:00.000Z',
        updatedBy: 'someone@else.se',
        changeNote: 'nope',
      },
      etag,
    );

    expect(response.status).toBe(200);
    const saved = SaveTemplateResponseSchema.parse(response.jsonBody);
    expect(saved.draft).toEqual({
      ...template,
      name: 'Renamed',
      sections,
      revision: 3,
      status: 'draft',
      updatedAt: expect.any(String),
      updatedBy: 'boss@modig.se',
    });
    expect(Date.now() - Date.parse(saved.draft.updatedAt)).toBeLessThan(60_000);
    expect(saved.hasUnpublishedChanges).toBe(true);

    const newEtag = etagOf(response);
    expect(newEtag).not.toBe(etag);
    expect(await storedDraft(template.id)).toEqual({ data: saved.draft, etag: newEtag });
  });

  it('reports no unpublished changes once the draft matches the latest revision', async () => {
    const { template, etag } = await seeded();
    const changed = await put(template.id, { ...editable(template), name: 'Changed' }, etag);
    const reverted = await put(template.id, editable(template), etagOf(changed));
    expect(SaveTemplateResponseSchema.parse(reverted.jsonBody).hasUnpublishedChanges).toBe(false);
  });

  it('saves a template stored with spare lines without them, and that is no unpublished change', async () => {
    const template = draftTemplate({ revision: 3 });
    // The draft and the revisions were stored before spare lines were removed; the draft's
    // sections had their own numbers of them, the revisions too.
    const etag = await storeTemplate(withSpareLines(template), [1, 2]);
    const response = await put(template.id, editable(template), etag);
    expect(response.status).toBe(200);
    const saved = SaveTemplateResponseSchema.parse(response.jsonBody);
    expect(saved.hasUnpublishedChanges).toBe(false);
    const raw = await rawDraft(template.id);
    expect(raw).not.toHaveProperty('printSettings');
    expect(raw.sections).toEqual(template.sections);
  });

  it('writes the normalised revision over a stale stored one', async () => {
    const template = draftTemplate({ revision: 11 });
    const etag = await storeTemplate(template, [4]);
    const response = await put(template.id, editable(template), etag);
    expect(SaveTemplateResponseSchema.parse(response.jsonBody).draft.revision).toBe(5);
    expect((await storedDraft(template.id))?.data.revision).toBe(5);
  });

  it('removes a machine template’s picture when the editor leaves it out', async () => {
    const machine = machineTemplate({ coverImageId: newId() });
    const etag = await storeTemplate(machine);
    const { coverImageId: _, ...withoutCover } = editable(machine);
    const response = await put(machine.id, withoutCover, etag);
    expect(SaveTemplateResponseSchema.parse(response.jsonBody).draft.coverImageId).toBeUndefined();
    expect((await storedDraft(machine.id))?.data).not.toHaveProperty('coverImageId');
  });

  it('keeps a final inspection under its machine template, for its model and with its picture, whatever is sent', async () => {
    const machine = machineTemplate({ coverImageId: 'cover4' });
    await storeTemplate(machine);
    const template = draftTemplate({ parentId: machine.id });
    const etag = await storeTemplate(template);
    const response = await put(
      template.id,
      { ...editable(template), modelCode: 'IM', coverImageId: 'other1', parentId: newId() },
      etag,
    );
    expect(response.status).toBe(200);
    // Answered as it is read: with the machine template's picture.
    expect(SaveTemplateResponseSchema.parse(response.jsonBody).draft).toMatchObject({
      parentId: machine.id,
      modelCode: 'RMMG',
      coverImageId: 'cover4',
    });
    // Stored without it: the picture is the machine template's alone.
    const stored = (await storedDraft(template.id))?.data;
    expect(stored).toMatchObject({ parentId: machine.id, modelCode: 'RMMG' });
    expect(stored).not.toHaveProperty('coverImageId');
  });

  it('400 for a checklist on a machine template: it only holds documents', async () => {
    const machine = machineTemplate();
    const etag = await storeTemplate(machine);
    const { sections } = draftTemplate();
    const response = await put(machine.id, { ...editable(machine), sections }, etag);
    expect(response.status).toBe(400);
    expect(errorOf(response).message).toMatch(/no checklist of its own/);
    expect((await storedDraft(machine.id))?.data).toEqual(machine);
  });

  it('400 without If-Match, and with "*"', async () => {
    const { template } = await seeded();
    for (const ifMatch of [null, '*']) {
      const response = await put(template.id, editable(template), ifMatch);
      expect(response.status).toBe(400);
      expect(errorOf(response).error).toBe('bad_request');
    }
  });

  it('412 for a stale ETag, leaving the newer save in place', async () => {
    const { template, etag } = await seeded();
    const first = await put(template.id, { ...editable(template), name: 'First' }, etag);
    expect(first.status).toBe(200);

    const stale = await put(template.id, { ...editable(template), name: 'Second' }, etag);
    expect(stale.status).toBe(412);
    expect(errorOf(stale).error).toBe('precondition_failed');
    expect((await storedDraft(template.id))?.data.name).toBe('First');
  });

  it('400 with the zod issues for an invalid body', async () => {
    const { template, etag } = await seeded();
    const [first, ...rest] = template.sections;
    const response = await put(
      template.id,
      { ...editable(template), sections: [{ ...first!, title: 'x'.repeat(201) }, ...rest] },
      etag,
    );
    expect(response.status).toBe(400);
    expect(errorOf(response).details).toEqual([
      expect.objectContaining({ path: ['sections', 0, 'title'] }),
    ]);
  });

  it('400 for a guide with more images than allowed; as many as allowed are saved', async () => {
    const { template, etag } = await seeded();
    const [section] = template.sections;
    const images = Array.from({ length: MAX_GUIDE_IMAGES + 1 }, () => ({
      imageId: newId(),
      verdict: 'good' as const,
      annotations: [],
    }));
    const withGuide = (guide: { images: typeof images }) => [
      { ...section!, items: [{ ...section!.items[0]!, guide }, ...section!.items.slice(1)] },
      ...template.sections.slice(1),
    ];
    const tooMany = await put(
      template.id,
      { ...editable(template), sections: withGuide({ images }) },
      etag,
    );
    expect(tooMany.status).toBe(400);
    expect(errorOf(tooMany).details).toEqual([
      expect.objectContaining({ path: ['sections', 0, 'items', 0, 'guide', 'images'] }),
    ]);
    expect(await storedDraft(template.id)).toMatchObject({ etag });

    const allowed = withGuide({ images: images.slice(1) });
    const saved = await put(template.id, { ...editable(template), sections: allowed }, etag);
    expect(saved.status).toBe(200);
    expect(SaveTemplateResponseSchema.parse(saved.jsonBody).draft.sections).toEqual(allowed);
  });

  it('400 for a malformed row id', async () => {
    const { template, etag } = await seeded();
    const [section] = template.sections;
    const sections = [{ ...section!, items: [{ id: 'not/an/id', text: 'x' }] }];
    expect((await put(template.id, { ...editable(template), sections }, etag)).status).toBe(400);
  });

  it('400 for duplicate section ids, and for a row id used in two sections', async () => {
    const { template, etag } = await seeded();
    const [first, second] = template.sections;
    const twinSections = [first!, { ...second!, id: first!.id }];
    const twinRows = [first!, { ...second!, items: [first!.items[0]!] }];

    for (const sections of [twinSections, twinRows]) {
      const response = await put(template.id, { ...editable(template), sections }, etag);
      expect(response.status).toBe(400);
      expect(errorOf(response).message).toMatch(/needs its own id/);
    }
    expect(await storedDraft(template.id)).toMatchObject({ etag });
  });

  it('404 for an unknown template', async () => {
    const response = await put(newId(), editable(draftTemplate()), '"0x8DC1"');
    expect(response.status).toBe(404);
  });

  describe('of a machine template', () => {
    async function seededMachine() {
      const machine = machineTemplate();
      const etag = await storeTemplate(machine);
      return { machine, etag };
    }

    it('changes the model to a free one from the settings, for everything it holds', async () => {
      const { machine, etag } = await seededMachine();
      const inspection = draftTemplate({ parentId: machine.id, revision: 2 });
      await storeTemplate(inspection, [1]);
      const response = await put(machine.id, { ...editable(machine), modelCode: 'IM' }, etag);
      expect(response.status).toBe(200);
      expect((await storedDraft(machine.id))?.data.modelCode).toBe('IM');
      // Its final inspection is for the new model at once, without a save or a publish.
      const detail = TemplateDetailSchema.parse((await get(inspection.id)).jsonBody);
      expect(detail.draft.modelCode).toBe('IM');
      expect(detail.hasUnpublishedChanges).toBe(false);
    });

    it('400 when changing to a model that is not in the settings', async () => {
      const { machine, etag } = await seededMachine();
      const response = await put(machine.id, { ...editable(machine), modelCode: 'NOPE' }, etag);
      expect(response.status).toBe(400);
    });

    it('409 when changing to a model another machine template uses', async () => {
      const { machine, etag } = await seededMachine();
      await storeTemplate(machineTemplate({ name: 'RigiMill MT', modelCode: 'RMMT' }));
      const response = await put(machine.id, { ...editable(machine), modelCode: 'RMMT' }, etag);
      expect(response.status).toBe(409);
      expect((await storedDraft(machine.id))?.data.modelCode).toBe('RMMG');
    });

    it('412, not a model error, for a stale save that also changes the model', async () => {
      const { machine, etag } = await seededMachine();
      await storeTemplate(machineTemplate({ name: 'RigiMill MT', modelCode: 'RMMT' }));
      const first = await put(machine.id, { ...editable(machine), name: 'First' }, etag);
      const before = await storedDraft(machine.id);
      expect(before?.etag).toBe(etagOf(first));

      // An outdated editor must see the conflict, whatever else is wrong with its save.
      for (const modelCode of ['RMMT', 'NOPE']) {
        const stale = await put(machine.id, { ...editable(machine), modelCode }, etag);
        expect(stale.status).toBe(412);
      }
      expect(await storedDraft(machine.id)).toEqual(before);
    });

    it('still saves one whose model has since been removed from the settings', async () => {
      const { machine, etag } = await seededMachine();
      await writeSettings([{ code: 'IM', name: 'IM8' }]);
      const response = await put(machine.id, { ...editable(machine), name: 'Still here' }, etag);
      expect(response.status).toBe(200);
    });
  });
});
