import type { MachineCheck } from '@modig/shared';
import { ChevronRight, LoaderCircle, Plus, ScanSearch } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router';
import { Button } from '../../components/Button';
import { useImageUrl } from '../../lib/images';
import { formatDate } from '../../lib/format';
import { usePersonName } from '../../lib/usePeople';
import { StateBadge } from '../inspections/StateBadge';
import { CHECK_PATHS } from '../machines/model';
import { Badge } from '../templates/Badge';
import { findingsText, spotChecksOf, spotChecksSummary } from './model';

type Props = {
  /** Every check of the machine: the section shows its spot checks. */
  checks: readonly MachineCheck[];
  /** A new one is on its way: no second. */
  starting: boolean;
  onStart: () => void;
  /** The section's id, for links to jump to. */
  id?: string;
};

/**
 * A machine's spot checks under its final inspection, the newest first: each with its number and
 * state, what was looked at, when and by whom, the first photos of what was found, and how many
 * findings are still open. A row opens the spot check.
 */
export function SpotChecksSection({ checks, starting, onStart, id }: Props) {
  const titleId = useId();
  const spotChecks = spotChecksOf(checks);
  const summary = spotChecksSummary(spotChecks);
  return (
    <section id={id} aria-labelledby={titleId} className="scroll-mt-24">
      <div className="mb-3 flex min-h-9 flex-wrap items-center justify-between gap-2">
        <h2 id={titleId} className="flex items-center gap-2 text-base font-semibold text-ink-900">
          Spot checks
          {summary && (
            <span className="text-sm font-normal text-ink-500 tabular-nums">{summary}</span>
          )}
        </h2>
        <Button variant="secondary" onClick={onStart} disabled={starting}>
          {starting ? (
            <LoaderCircle size={16} aria-hidden="true" className="animate-spin" />
          ) : (
            <Plus size={16} aria-hidden="true" />
          )}
          New spot check
        </Button>
      </div>
      {spotChecks.length > 0 ? (
        <ul className="divide-y divide-ink-100 overflow-hidden rounded-lg border border-ink-200 bg-surface">
          {spotChecks.map((check) => (
            <SpotCheckRow key={check.id} check={check} />
          ))}
        </ul>
      ) : (
        <p className="flex items-center gap-2 rounded-lg border border-dashed border-ink-300 px-4 py-3.5 text-sm text-ink-500">
          <ScanSearch size={16} aria-hidden="true" className="shrink-0 text-ink-400" />
          No spot checks on this machine. Start one when something is looked at outside the
          checklists.
        </p>
      )}
    </section>
  );
}

function SpotCheckRow({ check }: { check: MachineCheck }) {
  const personName = usePersonName();
  const { open } = check.deviations;
  const findings = check.spot?.findings ?? 0;
  const about = check.spot?.about.trim() ?? '';
  const by = check.spot ? personName(check.spot.createdBy) : '';
  return (
    <li className="@container relative hover:bg-ink-50">
      {/* Laid out by the row's width: on a phone the photos and the counts go under the text. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 pr-10 pl-4">
        <div className="min-w-0 flex-1 basis-64">
          <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            {/* The whole row opens it: the link is stretched over the row. */}
            <Link
              to={`${CHECK_PATHS.spot}/${check.id}`}
              className="font-medium text-ink-900 tabular-nums after:absolute after:inset-0 hover:underline"
            >
              {check.number}
            </Link>
            <StateBadge state={check.state} />
          </p>
          {about && <p className="mt-0.5 truncate text-sm text-ink-700">{about}</p>}
          <p className="text-xs text-ink-500">
            {formatDate(check.spot?.createdAt ?? check.updatedAt)}
            {by && ` · ${by}`}
          </p>
        </div>
        {(check.spot?.photos.length ?? 0) > 0 && (
          <div className="flex items-center gap-1.5">
            {check.spot?.photos.map((imageId) => (
              <Thumbnail key={imageId} imageId={imageId} />
            ))}
          </div>
        )}
        <div className="flex items-center gap-3 @min-[40rem]:justify-end">
          <p className="text-sm text-ink-700 tabular-nums @min-[40rem]:w-24 @min-[40rem]:text-right">
            {findingsText(findings)}
          </p>
          <span className="empty:hidden @min-[40rem]:w-20 @min-[40rem]:text-right @min-[40rem]:empty:block">
            {open > 0 ? (
              <Badge tone="nok">{open} open</Badge>
            ) : findings > 0 ? (
              <Badge tone="ok">All closed</Badge>
            ) : null}
          </span>
        </div>
      </div>
      <ChevronRight
        size={16}
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-ink-400"
      />
    </li>
  );
}

/** A finding's photo, small; an empty frame until its address has arrived. */
function Thumbnail({ imageId }: { imageId: string }) {
  const url = useImageUrl(imageId);
  return url.data ? (
    <img
      src={url.data}
      alt=""
      loading="lazy"
      className="h-11 w-14 rounded-md border border-ink-200 object-cover"
    />
  ) : (
    <span aria-hidden="true" className="h-11 w-14 rounded-md border border-ink-200 bg-ink-100" />
  );
}
