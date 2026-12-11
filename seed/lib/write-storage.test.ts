import { text } from 'node:stream/consumers';
import type { BlockBlobClient } from '@azure/storage-blob';
import { beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import {
  blobNames,
  CONTAINERS,
  SettingsSchema,
  TemplateSchema,
  type Settings,
} from '@modig/shared';
import { parseRealWorkbook, REAL_WORKBOOK_FILE } from '../test/real-workbook';
import { buildTemplateDocuments, draftOf, machineTemplateOf } from './build-documents';
import type { ParsedWorkbook } from './parse-workbook';
import { connectStorage, writeSeed, type Storage } from './write-storage';

// Runs against the private in-memory Azurite from test/azurite-global-setup.ts.
const storage: Storage = connectStorage(inject('storageConnectionString'));
const options = { sourceFile: REAL_WORKBOOK_FILE, now: new Date('2026-10-06T09:00:00.000Z') };

const templates = storage.blobService.getContainerClient(CONTAINERS.templates);
const settingsBlob = storage.blobService
  .getContainerClient(CONTAINERS.config)
  .getBlockBlobClient(blobNames.settings);

async function readBlob(blob: BlockBlobClient) {
  const response = await blob.download();
  const body = response.readableStreamBody ? await text(response.readableStreamBody) : '';
  return { json: JSON.parse(body) as unknown, etag: response.etag, type: response.contentType };
}

async function templateBlobNames(): Promise<string[]> {
  const names: string[] = [];
  for await (const { name } of templates.listBlobsFlat()) names.push(name);
  return names.sort();
}

describe('writeSeed', () => {
  let parsed: ParsedWorkbook;
  beforeAll(async () => {
    parsed = await parseRealWorkbook();
  });

  beforeEach(async () => {
    for await (const { name } of storage.blobService.listContainers()) {
      await storage.blobService.deleteContainer(name);
    }
    await storage.deviations.deleteTable();
  });

  it('first run creates containers, table, settings, and the machine template with its final inspection', async () => {
    const report = await writeSeed(storage, parsed, options);

    expect(report.createdContainers).toEqual(Object.values(CONTAINERS));
    expect(report.settings).toEqual({
      action: 'created',
      modelCodes: ['HHVSingle', 'HHVDUO', 'MILLEX', 'RMMT', 'RMMG', 'IM'],
    });
    if (report.template.action !== 'created') throw new Error('expected a new template');
    const { templateId, machineTemplateId } = report.template;
    if (!machineTemplateId) throw new Error('expected a machine template');
    expect(report.template).toMatchObject({ publishedRevision: 2, draftRevision: 3 });

    // Listing fails with TableNotFound unless the deviations table exists.
    await expect(storage.deviations.listEntities().next()).resolves.toMatchObject({ done: true });

    expect(await templateBlobNames()).toEqual(
      [
        blobNames.templateDraft(machineTemplateId),
        blobNames.templateDraft(templateId),
        blobNames.templateRevision(templateId, 2),
      ].sort(),
    );
    // The machine template: the holder, with the model and a name and nothing to publish.
    const machine = await readBlob(
      templates.getBlockBlobClient(blobNames.templateDraft(machineTemplateId)),
    );
    expect(machine.type).toBe('application/json');
    expect(TemplateSchema.parse(machine.json)).toMatchObject({
      id: machineTemplateId,
      kind: 'machine',
      modelCode: 'RMMG',
      name: 'RigiMill MG',
      status: 'draft',
      sections: [],
    });
    const published = await readBlob(
      templates.getBlockBlobClient(blobNames.templateRevision(templateId, 2)),
    );
    const draft = await readBlob(templates.getBlockBlobClient(blobNames.templateDraft(templateId)));
    expect(published.type).toBe('application/json');
    expect(draft.type).toBe('application/json');

    const publishedDoc = TemplateSchema.parse(published.json);
    const draftDoc = TemplateSchema.parse(draft.json);
    expect(publishedDoc).toMatchObject({
      id: templateId,
      kind: 'final',
      parentId: machineTemplateId,
      modelCode: 'RMMG',
      name: 'RigiMill MG',
      status: 'published',
      revision: 2,
      changeNote: 'Imported from Final_Inspection_rev_2.xlsm',
    });
    expect(draftDoc).toMatchObject({
      id: templateId,
      parentId: machineTemplateId,
      status: 'draft',
      revision: 3,
    });
    expect(draftDoc.sections).toEqual(publishedDoc.sections);
    expect(publishedDoc.sections.map((s) => s.items.length)).toEqual([20, 15, 10, 5, 22, 18]);

    const settings = SettingsSchema.parse((await readBlob(settingsBlob)).json);
    expect(settings).toMatchObject({
      machineModels: parsed.models,
      defaultLocation: 'Kalmar, Sweden',
      updatedBy: 'seed',
    });
  });

  it('second run changes nothing', async () => {
    const first = await writeSeed(storage, parsed, options);
    const before = await Promise.all((await templateBlobNames()).map(etagOf));
    const settingsBefore = (await settingsBlob.getProperties()).etag;

    const second = await writeSeed(storage, parsed, options);

    expect(second).toEqual({
      createdContainers: [],
      settings: { action: 'unchanged' },
      template: { action: 'skipped', templateId: first.template.templateId },
    });
    expect(await Promise.all((await templateBlobNames()).map(etagOf))).toEqual(before);
    expect((await settingsBlob.getProperties()).etag).toBe(settingsBefore);
  });

  it('never touches existing settings, so removed and recoded models stay that way', async () => {
    await writeSeed(storage, parsed, options);
    const stored = await readBlob(settingsBlob);
    const edited: Settings = {
      ...SettingsSchema.parse(stored.json),
      machineModels: [
        { code: 'RMMG', name: 'RigiMill MG Gen 2' },
        { code: 'RMT', name: 'RigiMill MT' },
      ],
      defaultLocation: 'Göteborg, Sweden',
      updatedBy: 'admin@modig.se',
    };
    const body = JSON.stringify(edited);
    const { etag } = await settingsBlob.upload(body, Buffer.byteLength(body), {
      conditions: { ifMatch: stored.etag },
    });

    const report = await writeSeed(storage, parsed, options);

    expect(report.settings).toEqual({ action: 'unchanged' });
    const after = await readBlob(settingsBlob);
    expect(after.etag).toBe(etag);
    expect(after.json).toEqual(edited);
  });

  it('still knows the seeded template after an admin moved it to another model', async () => {
    const first = await writeSeed(storage, parsed, options);
    if (first.template.action !== 'created') throw new Error('expected a new template');
    // The model is the machine template's; a save of the final inspection records it too.
    for (const id of [first.template.machineTemplateId!, first.template.templateId]) {
      const draftBlob = templates.getBlockBlobClient(blobNames.templateDraft(id));
      const moved = JSON.stringify({
        ...TemplateSchema.parse((await readBlob(draftBlob)).json),
        modelCode: 'RMMT',
      });
      await draftBlob.upload(moved, Buffer.byteLength(moved));
    }
    const before = await templateBlobNames();

    for (let run = 0; run < 2; run++) {
      const report = await writeSeed(storage, parsed, options);
      expect(report.template).toEqual({ action: 'skipped', templateId: first.template.templateId });
    }
    expect(await templateBlobNames()).toEqual(before);
  });

  it('is not stopped by a template for another model', async () => {
    await templates.createIfNotExists();
    const other = JSON.stringify({ modelCode: 'HHVSingle' });
    await templates
      .getBlockBlobClient(blobNames.templateDraft('otherModel000001'))
      .upload(other, Buffer.byteLength(other));

    const report = await writeSeed(storage, parsed, options);

    expect(report.template.action).toBe('created');
  });

  it('is not stopped by a quality check for the model: it is not the model’s template', async () => {
    await templates.createIfNotExists();
    // Left behind for RMMG, its machine's template since moved or deleted.
    const check = JSON.stringify({
      kind: 'quality',
      parentId: 'machine000000001',
      modelCode: 'RMMG',
    });
    await templates
      .getBlockBlobClient(blobNames.templateDraft('qualityCheck0001'))
      .upload(check, Buffer.byteLength(check));

    const report = await writeSeed(storage, parsed, options);

    expect(report.template.action).toBe('created');
  });

  it('leaves a model alone that has a machine template, whatever is under it', async () => {
    await templates.createIfNotExists();
    // An admin's own, still empty.
    const own = JSON.stringify(
      machineTemplateOf(
        buildTemplateDocuments(parsed, {
          machineTemplateId: 'ownMachine000001',
          templateId: 'unused0000000001',
          sourceFile: REAL_WORKBOOK_FILE,
          now: options.now.toISOString(),
        }).draft,
        'ownMachine000001',
      ),
    );
    await templates
      .getBlockBlobClient(blobNames.templateDraft('ownMachine000001'))
      .upload(own, Buffer.byteLength(own));

    const report = await writeSeed(storage, parsed, options);

    expect(report.template).toEqual({ action: 'skipped', templateId: 'ownMachine000001' });
    expect(await templateBlobNames()).toEqual([blobNames.templateDraft('ownMachine000001')]);
  });

  it('leaves a template alone from before final inspections were kept under one', async () => {
    await templates.createIfNotExists();
    // One document was the template and its final inspection; the app splits it when read.
    const { draft } = buildTemplateDocuments(parsed, {
      machineTemplateId: 'unused0000000001',
      templateId: 'legacyTemplate01',
      sourceFile: REAL_WORKBOOK_FILE,
      now: options.now.toISOString(),
    });
    const { parentId: _parentId, ...legacy } = draft;
    const body = JSON.stringify(legacy);
    await templates
      .getBlockBlobClient(blobNames.templateDraft('legacyTemplate01'))
      .upload(body, Buffer.byteLength(body));

    const report = await writeSeed(storage, parsed, options);

    expect(report.template).toEqual({ action: 'skipped', templateId: 'legacyTemplate01' });
    expect(await templateBlobNames()).toEqual([blobNames.templateDraft('legacyTemplate01')]);
  });

  it('completes an import that stopped before the machine template was written', async () => {
    const { published, draft } = buildTemplateDocuments(parsed, {
      machineTemplateId: 'crashedMachine01',
      templateId: 'crashedTemplate1',
      sourceFile: REAL_WORKBOOK_FILE,
      now: options.now.toISOString(),
    });
    await templates.createIfNotExists();
    for (const [name, document] of [
      [blobNames.templateRevision(published.id, 2), published],
      [blobNames.templateDraft(draft.id), draft],
    ] as const) {
      const body = JSON.stringify(document);
      await templates.getBlockBlobClient(name).upload(body, Buffer.byteLength(body));
    }

    const report = await writeSeed(storage, parsed, options);

    expect(report.template).toEqual({
      action: 'resumed',
      templateId: 'crashedTemplate1',
      machineTemplateId: 'crashedMachine01',
      publishedRevision: 2,
      draftRevision: 3,
    });
    const machine = TemplateSchema.parse(
      (await readBlob(templates.getBlockBlobClient(blobNames.templateDraft('crashedMachine01'))))
        .json,
    );
    expect(machine).toMatchObject({
      id: 'crashedMachine01',
      kind: 'machine',
      name: 'RigiMill MG',
      modelCode: 'RMMG',
      sections: [],
    });
    expect((await writeSeed(storage, parsed, options)).template).toEqual({
      action: 'skipped',
      templateId: 'crashedTemplate1',
    });
  });

  it('completes an import that stopped after the published revision, with its item ids', async () => {
    const crashedId = 'crashedTemplate1';
    const { published } = buildTemplateDocuments(parsed, {
      machineTemplateId: 'crashedMachine01',
      templateId: crashedId,
      sourceFile: REAL_WORKBOOK_FILE,
      now: options.now.toISOString(),
    });
    await templates.createIfNotExists();
    const body = JSON.stringify(published);
    await templates
      .getBlockBlobClient(blobNames.templateRevision(crashedId, 2))
      .upload(body, Buffer.byteLength(body));

    const report = await writeSeed(storage, parsed, options);

    expect(report.template).toEqual({
      action: 'resumed',
      templateId: crashedId,
      machineTemplateId: 'crashedMachine01',
      publishedRevision: 2,
      draftRevision: 3,
    });
    expect(await templateBlobNames()).toEqual([
      blobNames.templateDraft('crashedMachine01'),
      blobNames.templateDraft(crashedId),
      blobNames.templateRevision(crashedId, 2),
    ]);
    const draft = TemplateSchema.parse(
      (await readBlob(templates.getBlockBlobClient(blobNames.templateDraft(crashedId)))).json,
    );
    expect(draft).toEqual(draftOf(published));
    expect(draft.sections).toEqual(published.sections);

    // And the next run sees a finished import.
    expect((await writeSeed(storage, parsed, options)).template).toEqual({
      action: 'skipped',
      templateId: crashedId,
    });
  });
});

async function etagOf(name: string): Promise<string> {
  const { etag } = await templates.getBlockBlobClient(name).getProperties();
  return `${name}@${etag}`;
}
