/**
 * Change requests: someone reading or following an assembly instruction flags a step that is
 * wrong ("the bolt list misses the washers"), or someone doing a quality check flags a row of it
 * ("the limit should be 0.05"), and the admins, who write them, see it as a ticket to fix. A
 * ticket remembers where it was flagged (the document, the step or row as it read then, the
 * machine if it was on one) so it is understood after the step has changed.
 *
 * Stored one blob per request: `config/change-requests/{id}.json`.
 */
import { z } from 'zod';
import { IdSchema, ModelCodeSchema } from './schemas';

const IsoDateTime = z.iso.datetime({ offset: true });

/** What was flagged: a step of an assembly instruction, or a row of a quality check. */
export const CHANGE_REQUEST_KINDS = ['assembly', 'quality'] as const;
export type ChangeRequestKind = (typeof CHANGE_REQUEST_KINDS)[number];

export const CHANGE_REQUEST_STATUSES = ['open', 'fixed'] as const;
export type ChangeRequestStatus = (typeof CHANGE_REQUEST_STATUSES)[number];

/** What is wrong, in the flagger's words. */
export const ChangeRequestMessageSchema = z
  .string()
  .trim()
  .min(1, 'Describe what is wrong')
  .max(2000);

export const ChangeRequestSchema = z.object({
  id: IdSchema,
  /** Requests stored before quality checks could be flagged have none: assembly instructions. */
  kind: z.enum(CHANGE_REQUEST_KINDS).default('assembly'),
  /**
   * The assembly instruction and the step flagged, or the quality check (its template) and the
   * row (`Item.id`, stable through revisions).
   */
  templateId: IdSchema,
  itemId: IdSchema,
  /**
   * As they read when it was flagged: the document's name, its model, the task (a quality
   * check's section) and the step (its row).
   */
  templateName: z.string(),
  /** Left out for a general card's document, which is no model's. */
  modelCode: ModelCodeSchema.optional(),
  /** The published revision that was read. */
  templateRevision: z.number().int().min(1),
  taskTitle: z.string(),
  /** "3.12"; a quality check's row "1.c". */
  stepRef: z.string(),
  stepText: z.string(),
  /** The machine it was flagged on, when it was while building one. */
  machineRef: IdSchema.optional(),
  /** Its Machine ID; a quality check's own when it is not one of a machine's checks. */
  machineName: z.string().optional(),
  /** A quality check's row: the check being done (an inspection) and its number, "QC-2026-0007". */
  inspectionId: IdSchema.optional(),
  inspectionNumber: z.string().optional(),
  message: ChangeRequestMessageSchema,
  createdAt: IsoDateTime,
  /** The signed-in account (email). */
  createdBy: z.string(),
  status: z.enum(CHANGE_REQUEST_STATUSES),
  /** Set when an admin marks it fixed (cleared when it is reopened). */
  fixedAt: IsoDateTime.optional(),
  fixedBy: z.string().optional(),
  /** What was done about it, if the admin says. */
  resolution: z.string().max(2000).optional(),
});
export type ChangeRequest = z.infer<typeof ChangeRequestSchema>;
export const ChangeRequestListSchema = z.array(ChangeRequestSchema);

/** A step of an assembly instruction, flagged where it is read or on a machine. */
export const FlagStepSchema = z.object({
  templateId: IdSchema,
  itemId: IdSchema,
  message: ChangeRequestMessageSchema,
  /** The machine it is flagged on, if any: its copy of the instruction is what was read. */
  machineId: IdSchema.optional(),
});
export type FlagStep = z.infer<typeof FlagStepSchema>;

/** A row of a quality check, flagged while it is done: the check's own checklist is what was read. */
export const FlagRowSchema = z.object({
  inspectionId: IdSchema,
  itemId: IdSchema,
  message: ChangeRequestMessageSchema,
});
export type FlagRow = z.infer<typeof FlagRowSchema>;

/**
 * POST /api/change-requests: flag a step of an assembly instruction (`templateId`), or a row of
 * a quality check being done (`inspectionId`).
 */
export const CreateChangeRequestSchema = z.union([FlagRowSchema, FlagStepSchema]);
export type CreateChangeRequest = z.infer<typeof CreateChangeRequestSchema>;

/** "step" for an assembly instruction's, "row" for a quality check's. */
export const CHANGE_REQUEST_NOUNS: Record<ChangeRequestKind, string> = {
  assembly: 'step',
  quality: 'row',
};

/** POST /api/change-requests/{id}: mark it fixed (with what was done), or open again. */
export const UpdateChangeRequestSchema = z.object({
  status: z.enum(CHANGE_REQUEST_STATUSES),
  resolution: z.string().trim().max(2000).optional(),
});
export type UpdateChangeRequest = z.infer<typeof UpdateChangeRequestSchema>;

/** GET /api/change-requests/summary: how many are open, for the admins' sidebar. */
export const ChangeRequestSummarySchema = z.object({ open: z.number().int().min(0) });
export type ChangeRequestSummary = z.infer<typeof ChangeRequestSummarySchema>;

/** Open ones first, the newest first among them; then the fixed, the latest fixed first. */
export function compareChangeRequests(a: ChangeRequest, b: ChangeRequest): number {
  if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
  const at = (request: ChangeRequest) =>
    request.status === 'open' ? request.createdAt : (request.fixedAt ?? request.createdAt);
  return at(b).localeCompare(at(a)) || a.id.localeCompare(b.id);
}
