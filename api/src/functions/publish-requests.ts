/**
 * Publish requests (shared/src/publishRequests.ts): a contributor asks for a draft to be
 * published, and an admin signs it off by publishing it (POST /api/templates/{id}/publish, which
 * takes the request away and records who asked) or sends it back.
 *
 *   POST   /api/templates/{id}/publish/request  contributor  If-Match, RequestPublish
 *                                                            → PublishRequest
 *   DELETE /api/templates/{id}/publish/request  contributor  → 204 (withdrawn, or one sent
 *                                                            back put away)
 *   POST   /api/templates/{id}/publish/return   admin        ReturnPublishRequest
 *                                                            → PublishRequest
 *   GET    /api/publish-requests                contributor  PublishRequestEntry[]
 *   GET    /api/publish-requests/summary        contributor  PublishRequestSummary
 *
 * The three under a template share the route of publishing itself (template-revisions.ts), which
 * keeps the number of registered functions down.
 */
import { app } from '@azure/functions';
import {
  comparePublishRequests,
  hasRole,
  hasUnpublishedChanges,
  RequestPublishSchema,
  ReturnPublishRequestSchema,
  validateForPublish,
  type PublishRequest,
  type PublishRequestEntry,
  type PublishRequestSummary,
} from '@modig/shared';
import {
  BadRequestError,
  ConflictError,
  endpoint,
  idParam,
  json,
  NotFoundError,
  PreconditionFailedError,
  readJsonBody,
  requireIfMatch,
} from '../lib/http';
import {
  deletePublishRequest,
  loadPublishRequest,
  loadPublishRequests,
  writePublishRequest,
} from '../lib/publishRequests';
import {
  loadLatestPublished,
  loadTemplate,
  machineTemplateNotPublished,
  templateNotFound,
} from '../lib/templates';

function requestNotFound(): NotFoundError {
  return new NotFoundError('Nobody has asked for this to be published.');
}

/**
 * Asks for the draft to be published. If-Match is the draft the contributor is looking at, so
 * what they ask for is what is saved; it must pass what publishing checks, and differ from the
 * latest revision. Asking again replaces the earlier request (one sent back, too).
 */
export const requestPublish = endpoint({ role: 'contributor' }, async (req, _context, user) => {
  const id = idParam(req);
  const ifMatch = requireIfMatch(req);
  const { changeNote } = await readJsonBody(req, RequestPublishSchema);

  const current = await loadTemplate(id);
  if (!current) throw templateNotFound();
  if (current.etag !== ifMatch) throw new PreconditionFailedError();
  if (current.draft.kind === 'machine') throw machineTemplateNotPublished();
  const issues = validateForPublish(current.draft);
  if (issues.length > 0) {
    const problems = issues.length === 1 ? 'one problem' : `${issues.length} problems`;
    throw new BadRequestError(`Fix ${problems} before asking to publish.`, issues);
  }
  if (!hasUnpublishedChanges(current.draft, await loadLatestPublished(current))) {
    throw new BadRequestError('Nothing has changed since the latest revision.');
  }

  const request: PublishRequest = {
    templateId: id,
    status: 'pending',
    ...(changeNote && { changeNote }),
    requestedAt: new Date().toISOString(),
    requestedBy: user.email,
  };
  await writePublishRequest(request);
  return json(200, request);
});

/** Withdraws a request, or puts away one that was sent back. The draft is left as it is. */
export const withdrawPublishRequest = endpoint({ role: 'contributor' }, async (req) => {
  if (!(await deletePublishRequest(idParam(req)))) throw requestNotFound();
  return { status: 204 };
});

/** An admin sends a waiting request back, saying what needs to change. */
export const returnPublishRequest = endpoint({ role: 'admin' }, async (req, _context, user) => {
  const id = idParam(req);
  const { comment } = await readJsonBody(req, ReturnPublishRequestSchema);
  const stored = await loadPublishRequest(id);
  if (!stored) throw requestNotFound();
  if (stored.data.status !== 'pending') {
    throw new ConflictError('This request was already sent back. Reload to see it.');
  }
  const returned: PublishRequest = {
    ...stored.data,
    status: 'returned',
    returnedAt: new Date().toISOString(),
    returnedBy: user.email,
    comment,
  };
  // Over the request that was read: one asked again meanwhile is a new one, not sent back.
  await writePublishRequest(returned, { ifMatch: stored.etag });
  return json(200, returned);
});

/** Every request with its document as it is now: the waiting ones first. */
export const listPublishRequests = endpoint({ role: 'contributor' }, async () => {
  const requests = await loadPublishRequests();
  const entries = await Promise.all(
    requests.map(async (request): Promise<PublishRequestEntry | null> => {
      const template = await loadTemplate(request.templateId);
      // Deleted since the listing: its request went with it.
      if (!template) return null;
      const { draft } = template;
      const published = await loadLatestPublished(template);
      return {
        ...request,
        kind: draft.kind,
        ...(draft.parentId && { parentId: draft.parentId }),
        name: draft.name,
        modelCode: draft.modelCode,
        draftRevision: draft.revision,
        publishedRevision: published?.revision ?? null,
        hasUnpublishedChanges: hasUnpublishedChanges(draft, published),
        updatedAt: draft.updatedAt,
        updatedBy: draft.updatedBy,
      };
    }),
  );
  return json(200, entries.filter((entry) => entry !== null).sort(comparePublishRequests));
});

/**
 * How many wait for the caller: for an admin the requests to sign off, for a contributor their
 * own that were sent back.
 */
export const publishRequestSummary = endpoint(
  { role: 'contributor' },
  async (_req, _context, user) => {
    const requests = await loadPublishRequests();
    const admin = hasRole(user.roles, 'admin');
    const summary: PublishRequestSummary = {
      waiting: requests.filter((request) =>
        admin
          ? request.status === 'pending'
          : request.status === 'returned' && request.requestedBy === user.email,
      ).length,
    };
    return json(200, summary);
  },
);

// One function for the list and its count (keeps the registration count low).
app.http('publishRequests', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'publish-requests/{view?}',
  handler: (req, context) => {
    if (!req.params.view) return listPublishRequests(req, context);
    if (req.params.view === 'summary') return publishRequestSummary(req, context);
    return Promise.resolve({ status: 404 });
  },
});
