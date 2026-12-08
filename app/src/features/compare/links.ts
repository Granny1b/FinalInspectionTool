/** One side of a comparison: the draft, or a published revision. */
export type CompareVersion = 'draft' | number;

/** The Compare page: just the picker, or a document with the two versions to set side by side. */
export function compareHref(templateId?: string, from?: number, to?: CompareVersion): string {
  if (!templateId) return '/compare';
  const params = new URLSearchParams();
  if (from !== undefined) params.set('from', String(from));
  if (to !== undefined) params.set('to', String(to));
  const query = params.toString();
  return `/compare/${templateId}${query ? `?${query}` : ''}`;
}
