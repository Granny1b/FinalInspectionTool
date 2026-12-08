/** Which two versions the Compare page sets side by side, from its address. */
import { parseRevision } from '../templates/queries';
import type { CompareVersion } from './links';

export type ComparedVersions = {
  /** The older side: a published revision, or null for nothing (all of the newer one is new). */
  from: number | null;
  /** The newer side. */
  to: CompareVersion;
};

/**
 * The two versions `?from=n&to=n|draft` asks for, of a document with these published revisions
 * (`revisions`, newest first). Without `to`: what would be published (the draft) while it has
 * unpublished changes or nothing is published, else the latest revision. Without `from`: the
 * latest revision beside the draft, the revision before beside a revision. A revision that was
 * never published counts as not asked for.
 */
export function comparedVersions(
  params: URLSearchParams,
  revisions: readonly number[],
  hasUnpublishedChanges: boolean,
): ComparedVersions {
  const latest = revisions[0] ?? null;
  const known = (value: number | null) =>
    value !== null && revisions.includes(value) ? value : null;
  const to: CompareVersion =
    params.get('to') === 'draft'
      ? 'draft'
      : (known(parseRevision(params.get('to'))) ??
        (hasUnpublishedChanges || latest === null ? 'draft' : latest));
  const before = to === 'draft' ? latest : (revisions.find((revision) => revision < to) ?? null);
  const from = params.has('from') ? known(parseRevision(params.get('from'))) : before;
  return { from, to };
}
