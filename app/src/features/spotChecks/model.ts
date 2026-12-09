/** Small pure helpers of the spot check's page and of the machine's list of them. */
import {
  INSPECTION_NOUNS,
  type InspectionDeviation,
  type InspectionFrontInput,
  type MachineCheck,
} from '@modig/shared';

/** "spot check", in the dialogs' sentences. */
export const SPOT_CHECK_NOUN = INSPECTION_NOUNS.spot;

/** "No findings", "1 finding", "3 findings". */
export function findingsText(count: number): string {
  if (count === 0) return 'No findings';
  return count === 1 ? '1 finding' : `${count} findings`;
}

/**
 * The front page with what was looked at; nothing typed is not kept as an empty text (the
 * server stores none either, so the two stay alike).
 */
export function withAbout(front: InspectionFrontInput, about: string): InspectionFrontInput {
  const { about: _previous, ...rest } = front;
  return about ? { ...rest, about } : rest;
}

/**
 * What removing a finding asks first, naming it by what was typed and its photos; null when
 * nothing was typed, chosen or photographed (it is removed without asking).
 */
export function removalQuestion({
  text,
  comment,
  resp,
  category,
  photos,
}: InspectionDeviation): string | null {
  if (!(text.trim() || comment.trim() || resp.trim() || category.trim() || photos.length > 0)) {
    return null;
  }
  const name = text.trim() || comment.trim();
  const withPhotos =
    photos.length === 0
      ? ''
      : photos.length === 1
        ? ', with its photo'
        : `, with its ${photos.length} photos`;
  return name
    ? `“${name}” is removed from the spot check${withPhotos}.`
    : `It is removed from the spot check${withPhotos}.`;
}

/** A machine's spot checks among its checks, as the API orders them: the newest first. */
export function spotChecksOf(checks: readonly MachineCheck[]): MachineCheck[] {
  return checks.filter((check) => check.kind === 'spot');
}

/** "3 · 2 open deviations" beside the section's heading: how many, and what is left of them. */
export function spotChecksSummary(checks: readonly MachineCheck[]): string {
  const open = checks.reduce((sum, check) => sum + check.deviations.open, 0);
  if (checks.length === 0) return '';
  if (open === 0) return String(checks.length);
  return `${checks.length} · ${open} open ${open === 1 ? 'deviation' : 'deviations'}`;
}
