/**
 * Publish requests: a contributor writes a draft and asks for it to be published; an admin signs
 * it off by publishing it, or sends it back with what needs to change. Nothing a contributor
 * writes reaches a machine before that.
 *
 * One request per document at most, stored beside its draft
 * (`templates/{id}/publish-request.json`), so it goes with the document when that is deleted. The
 * request follows the draft: it can be edited on while it waits, and the admin publishes the
 * draft as they see it.
 */
import { z } from 'zod';
import { IdSchema, ModelCodeSchema, TemplateKindSchema } from './schemas';

const IsoDateTime = z.iso.datetime({ offset: true });

/** `pending`: waiting for an admin. `returned`: an admin sent it back, with a comment. */
export const PUBLISH_REQUEST_STATUSES = ['pending', 'returned'] as const;
export type PublishRequestStatus = (typeof PUBLISH_REQUEST_STATUSES)[number];

/** The note for the revision history, as when publishing. */
const ChangeNoteSchema = z.string().trim().max(1000);

export const PublishRequestSchema = z.object({
  templateId: IdSchema,
  status: z.enum(PUBLISH_REQUEST_STATUSES),
  /** What the requester would write in the revision history; the admin may reword it. */
  changeNote: ChangeNoteSchema.optional(),
  requestedAt: IsoDateTime,
  /** The signed-in account (email). */
  requestedBy: z.string(),
  /** Set when an admin sends it back. */
  returnedAt: IsoDateTime.optional(),
  returnedBy: z.string().optional(),
  /** What needs to change before it can be published, in the admin's words. */
  comment: z.string().max(2000).optional(),
});
export type PublishRequest = z.infer<typeof PublishRequestSchema>;

/** POST /api/templates/{id}/publish/request (If-Match: the draft asked to be published). */
export const RequestPublishSchema = z.object({ changeNote: ChangeNoteSchema.optional() });
export type RequestPublish = z.infer<typeof RequestPublishSchema>;

/** POST /api/templates/{id}/publish/return: an admin sends it back. */
export const ReturnPublishRequestSchema = z.object({
  comment: z.string().trim().min(1, 'Say what needs to change').max(2000),
});
export type ReturnPublishRequest = z.infer<typeof ReturnPublishRequestSchema>;

/** GET /api/publish-requests: a request with the document it is for, as it is now. */
export const PublishRequestEntrySchema = PublishRequestSchema.extend({
  kind: TemplateKindSchema,
  /** A quality check's machine template. */
  parentId: IdSchema.optional(),
  name: z.string(),
  /** Left out for a general card's documents. */
  modelCode: ModelCodeSchema.optional(),
  /** The revision publishing it makes. */
  draftRevision: z.number().int().min(1),
  /** Latest published revision, or null if it has never been published. */
  publishedRevision: z.number().int().min(1).nullable(),
  /** False once the draft equals the latest revision again: nothing is left to publish. */
  hasUnpublishedChanges: z.boolean(),
  /** The draft's last save. */
  updatedAt: IsoDateTime,
  updatedBy: z.string(),
});
export type PublishRequestEntry = z.infer<typeof PublishRequestEntrySchema>;
export const PublishRequestListSchema = z.array(PublishRequestEntrySchema);

/**
 * GET /api/publish-requests/summary, for the sidebar: how many wait for the caller. For an admin
 * the ones to sign off; for a contributor their own that were sent back.
 */
export const PublishRequestSummarySchema = z.object({ waiting: z.number().int().min(0) });
export type PublishRequestSummary = z.infer<typeof PublishRequestSummarySchema>;

/** Waiting ones first, the oldest first among them; then the ones sent back, the latest first. */
export function comparePublishRequests(a: PublishRequest, b: PublishRequest): number {
  if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
  if (a.status === 'pending') {
    return a.requestedAt.localeCompare(b.requestedAt) || a.templateId.localeCompare(b.templateId);
  }
  return (
    (b.returnedAt ?? b.requestedAt).localeCompare(a.returnedAt ?? a.requestedAt) ||
    a.templateId.localeCompare(b.templateId)
  );
}
