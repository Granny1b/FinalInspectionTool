import type * as AzureFunctions from '@azure/functions';
import type { HttpRequest, HttpResponseInit, InvocationContext } from '@azure/functions';
import {
  ApiErrorSchema,
  blobNames,
  CONTAINERS,
  newId,
  PublishRequestListSchema,
  PublishRequestSchema,
  PublishRequestSummarySchema,
  TemplateDetailSchema,
  TemplateSchema,
  type ApiError,
  type Template,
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
import { loadPublishRequest } from '../lib/publishRequests';
import { listBlobNames, readJson } from '../lib/storage';
import {
  listPublishRequests,
  publishRequestSummary,
  requestPublish,
  returnPublishRequest,
  withdrawPublishRequest,
} from './publish-requests';
import { publishTemplate } from './template-revisions';
import { deleteTemplate, getTemplate, saveTemplate } from './templates';

// Record the registrations instead of letting the package (in "test mode") warn about them.
const registrations = vi.hoisted((): [string, { route: string; methods: string[] }][] => []);
vi.mock('@azure/functions', async (importOriginal) => ({
  ...(await importOriginal<typeof AzureFunctions>()),
  app: {
    http: (name: string, options: { route: string; methods: string[] }) =>
      registrations.push([name, options]),
  },
}));

const admin = principal('boss@modig.se', ['admin']);
const elin = principal('elin.berg@modig.se', ['contributor']);
const omar = principal('omar.ali@modig.se', ['contributor']);
const sam = principal('sam.andersson@modig.se', ['inspector']);

beforeAll(useTestStorage);
beforeEach(async () => {
  await resetStorage();
  await writeSettings();
});

type Handler = (req: HttpRequest, context: InvocationContext) => Promise<HttpResponseInit>;
type Who = ReturnType<typeof principal> | null;

const call = (
  handler: Handler,
  options: { who?: Who; method?: string; id?: string; body?: unknown; ifMatch?: string } = {},
) =>
  handler(
    request({
      ...(options.who !== null && { principal: options.who ?? elin }),
      method: options.method ?? 'GET',
      ...(options.id && { params: { id: options.id } }),
      ...(options.body !== undefined && { body: JSON.stringify(options.body) }),
      ...(options.ifMatch && { headers: { 'If-Match': options.ifMatch } }),
    }),
    context(),
  );

const errorOf = (response: HttpResponseInit): ApiError => ApiErrorSchema.parse(response.jsonBody);

const ask = (id: string, ifMatch: string, body: unknown = {}, who: Who = elin) =>
  call(requestPublish, { who, method: 'POST', id, body, ifMatch });
const withdraw = (id: string, who: Who = elin) =>
  call(withdrawPublishRequest, { who, method: 'DELETE', id });
const sendBack = (id: string, body: unknown, who: Who = admin) =>
  call(returnPublishRequest, { who, method: 'POST', id, body });
const publish = (id: string, ifMatch: string, body: unknown = {}, who: Who = admin) =>
  call(publishTemplate, { who, method: 'POST', id, body, ifMatch });
const detailOf = async (id: string, who: Who = elin) =>
  TemplateDetailSchema.parse((await call(getTemplate, { who, id })).jsonBody);

/** Published as revision 1, then edited: the draft has one more row. */
async function editedInstruction(name = 'RMMG build') {
  const original = draftTemplate({ kind: 'assembly', name, revision: 2 });
  await storeTemplate(original, [1]);
  const draft: Template = {
    ...original,
    sections: [
      {
        ...original.sections[0]!,
        items: [...original.sections[0]!.items, { id: newId(), text: 'Mount the covers' }],
      },
      ...original.sections.slice(1),
    ],
  };
  const etag = await storeTemplate(draft);
  return { draft, etag };
}

describe('registration', () => {
  it('registers the list and its count as one function', () => {
    expect(registrations.find(([name]) => name === 'publishRequests')?.[1]).toMatchObject({
      methods: ['GET'],
      route: 'publish-requests/{view?}',
    });
  });
});

describe('asking to publish', () => {
  it('is for contributors and admins: 401 anonymous, 403 for an inspector', async () => {
    const { draft, etag } = await editedInstruction();
    expect((await ask(draft.id, etag, {}, null)).status).toBe(401);
    expect((await ask(draft.id, etag, {}, sam)).status).toBe(403);
    expect(await loadPublishRequest(draft.id)).toBeNull();
    expect((await ask(draft.id, etag, {}, admin)).status).toBe(200);
  });

  it('records who asked, when and their note, and shows on the document', async () => {
    const { draft, etag } = await editedInstruction();
    const response = await ask(draft.id, etag, { changeNote: '  Added the covers  ' });
    expect(response.status).toBe(200);
    const request = PublishRequestSchema.parse(response.jsonBody);
    expect(request).toEqual({
      templateId: draft.id,
      status: 'pending',
      changeNote: 'Added the covers',
      requestedAt: expect.any(String),
      requestedBy: 'elin.berg@modig.se',
    });
    expect((await detailOf(draft.id)).publishRequest).toEqual(request);
    // Nothing is published by asking.
    expect((await detailOf(draft.id)).revisions.map((entry) => entry.revision)).toEqual([1]);
  });

  it('needs the draft as it is saved, complete, and different from the latest revision', async () => {
    const { draft, etag } = await editedInstruction();
    expect((await call(requestPublish, { method: 'POST', id: draft.id, body: {} })).status).toBe(
      400,
    );
    expect((await ask(draft.id, '"0x1"')).status).toBe(412);
    expect((await ask(newId(), etag)).status).toBe(404);

    const incomplete: Template = {
      ...draft,
      sections: [{ ...draft.sections[0]!, title: '  ' }, ...draft.sections.slice(1)],
    };
    const refused = await ask(draft.id, await storeTemplate(incomplete));
    expect(refused.status).toBe(400);
    expect(errorOf(refused).message).toBe('Fix one problem before asking to publish.');
    expect(errorOf(refused).details).toEqual([
      {
        target: { kind: 'section', sectionId: draft.sections[0]!.id },
        message: 'Task 1 needs a title.',
      },
    ]);

    const unchanged = draftTemplate({ kind: 'assembly', name: 'Same', revision: 2 });
    const same = await ask(unchanged.id, await storeTemplate(unchanged, [1]));
    expect(same.status).toBe(400);
    expect(errorOf(same).message).toBe('Nothing has changed since the latest revision.');
    expect(await loadPublishRequest(draft.id)).toBeNull();
  });

  it('can be withdrawn, by another contributor too; the draft stays', async () => {
    const { draft, etag } = await editedInstruction();
    await ask(draft.id, etag);
    expect((await withdraw(draft.id, sam)).status).toBe(403);
    expect((await withdraw(draft.id, omar)).status).toBe(204);
    expect((await withdraw(draft.id)).status).toBe(404);
    expect((await detailOf(draft.id)).publishRequest).toBeUndefined();
    expect((await detailOf(draft.id)).hasUnpublishedChanges).toBe(true);
  });

  it('follows the draft: it can be edited on while the request waits', async () => {
    const { draft, etag } = await editedInstruction();
    await ask(draft.id, etag);
    const { name, modelCode, sections } = draft;
    const saved = await call(saveTemplate, {
      method: 'PUT',
      id: draft.id,
      body: { name: `${name}, 24 tools`, modelCode, sections },
      ifMatch: etag,
    });
    expect(saved.status).toBe(200);
    expect((await detailOf(draft.id)).publishRequest?.status).toBe('pending');
  });
});

describe('signing off', () => {
  it('a contributor cannot publish; an admin’s publish answers the request and names both', async () => {
    const { draft, etag } = await editedInstruction();
    await ask(draft.id, etag, { changeNote: 'Added the covers' });
    expect((await publish(draft.id, etag, {}, elin)).status).toBe(403);

    const response = await publish(draft.id, etag, { changeNote: 'Added the covers' });
    expect(response.status).toBe(200);
    const detail = TemplateDetailSchema.parse(response.jsonBody);
    expect(detail.publishRequest).toBeUndefined();
    expect(detail.revisions[0]).toMatchObject({
      revision: 2,
      publishedBy: 'boss@modig.se',
      requestedBy: 'elin.berg@modig.se',
      changeNote: 'Added the covers',
    });
    expect(await loadPublishRequest(draft.id)).toBeNull();
    const revision = await readJson(
      CONTAINERS.templates,
      blobNames.templateRevision(draft.id, 2),
      TemplateSchema,
    );
    expect(revision?.data).toMatchObject({
      updatedBy: 'boss@modig.se',
      requestedBy: 'elin.berg@modig.se',
    });
    // The draft that continues is nobody's request.
    const next = await readJson(
      CONTAINERS.templates,
      blobNames.templateDraft(draft.id),
      TemplateSchema,
    );
    expect(next?.data.requestedBy).toBeUndefined();
  });

  it('an admin’s own publish names no requester', async () => {
    const { draft, etag } = await editedInstruction();
    const detail = TemplateDetailSchema.parse((await publish(draft.id, etag)).jsonBody);
    expect(detail.revisions[0]?.requestedBy).toBeUndefined();

    // Nor does one the admin asked for themselves.
    const other = await editedInstruction('Other');
    await ask(other.draft.id, other.etag, {}, admin);
    const own = TemplateDetailSchema.parse((await publish(other.draft.id, other.etag)).jsonBody);
    expect(own.revisions[0]?.requestedBy).toBeUndefined();
    expect(own.publishRequest).toBeUndefined();
  });

  it('an admin sends it back with what to change; asking again starts over', async () => {
    const { draft, etag } = await editedInstruction();
    await ask(draft.id, etag, { changeNote: 'Added the covers' });

    expect((await sendBack(draft.id, { comment: 'No' }, elin)).status).toBe(403);
    expect((await sendBack(draft.id, { comment: '   ' })).status).toBe(400);
    expect((await sendBack(newId(), { comment: 'No' })).status).toBe(404);
    const response = await sendBack(draft.id, { comment: '  Step 1.3 needs a picture.  ' });
    expect(response.status).toBe(200);
    expect(PublishRequestSchema.parse(response.jsonBody)).toEqual({
      templateId: draft.id,
      status: 'returned',
      changeNote: 'Added the covers',
      requestedAt: expect.any(String),
      requestedBy: 'elin.berg@modig.se',
      returnedAt: expect.any(String),
      returnedBy: 'boss@modig.se',
      comment: 'Step 1.3 needs a picture.',
    });
    // Sent back once: there is nothing waiting to send back again.
    expect((await sendBack(draft.id, { comment: 'Again' })).status).toBe(409);
    expect((await detailOf(draft.id)).publishRequest?.status).toBe('returned');

    const again = PublishRequestSchema.parse((await ask(draft.id, etag, {}, omar)).jsonBody);
    expect(again).toEqual({
      templateId: draft.id,
      status: 'pending',
      requestedAt: expect.any(String),
      requestedBy: 'omar.ali@modig.se',
    });
  });

  it('a publish after a request was sent back names no requester and clears it', async () => {
    const { draft, etag } = await editedInstruction();
    await ask(draft.id, etag);
    await sendBack(draft.id, { comment: 'Not yet' });
    const detail = TemplateDetailSchema.parse((await publish(draft.id, etag)).jsonBody);
    expect(detail.revisions[0]?.requestedBy).toBeUndefined();
    expect(await loadPublishRequest(draft.id)).toBeNull();
  });

  it('a request goes with its document when that is deleted', async () => {
    const { draft, etag } = await editedInstruction();
    await ask(draft.id, etag);
    expect(
      (await call(deleteTemplate, { who: admin, method: 'DELETE', id: draft.id, ifMatch: etag }))
        .status,
    ).toBe(204);
    expect(await listBlobNames(CONTAINERS.templates, `${draft.id}/`)).toEqual([]);
    expect(PublishRequestListSchema.parse((await call(listPublishRequests)).jsonBody)).toEqual([]);
  });
});

describe('the list and its count', () => {
  it('lists every request with its document: waiting first, oldest first', async () => {
    const first = await editedInstruction('First');
    const second = await editedInstruction('Second');
    const third = await editedInstruction('Third');
    await ask(first.draft.id, first.etag, { changeNote: 'One' });
    await ask(second.draft.id, second.etag, {}, omar);
    await ask(third.draft.id, third.etag);
    await sendBack(first.draft.id, { comment: 'Not yet' });

    expect((await call(listPublishRequests, { who: null })).status).toBe(401);
    expect((await call(listPublishRequests, { who: sam })).status).toBe(403);
    const list = PublishRequestListSchema.parse((await call(listPublishRequests)).jsonBody);
    expect(list.map((entry) => `${entry.name}:${entry.status}`)).toEqual([
      'Second:pending',
      'Third:pending',
      'First:returned',
    ]);
    expect(list[0]).toMatchObject({
      templateId: second.draft.id,
      kind: 'assembly',
      modelCode: 'RMMG',
      draftRevision: 2,
      publishedRevision: 1,
      hasUnpublishedChanges: true,
      requestedBy: 'omar.ali@modig.se',
    });
    expect(list[2]).toMatchObject({ comment: 'Not yet', returnedBy: 'boss@modig.se' });
  });

  it('counts what waits for the caller: an admin’s to sign off, a contributor’s own sent back', async () => {
    const first = await editedInstruction('First');
    const second = await editedInstruction('Second');
    const third = await editedInstruction('Third');
    await ask(first.draft.id, first.etag);
    await ask(second.draft.id, second.etag, {}, omar);
    await ask(third.draft.id, third.etag);
    await sendBack(first.draft.id, { comment: 'Not yet' });

    const count = async (who: Who) =>
      PublishRequestSummarySchema.parse((await call(publishRequestSummary, { who })).jsonBody);
    expect(await count(admin)).toEqual({ waiting: 2 });
    expect(await count(elin)).toEqual({ waiting: 1 });
    expect(await count(omar)).toEqual({ waiting: 0 });
    expect((await call(publishRequestSummary, { who: sam })).status).toBe(403);
  });
});
