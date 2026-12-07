import { STATUS_LABELS, STATUSES, type Guide, type Status } from '@modig/shared';
import clsx from 'clsx';
import { Camera, ChevronDown, ImagePlus, Info } from 'lucide-react';
import type { ComponentPropsWithoutRef } from 'react';
import { imageCountText } from '../../guides/guide';
import { photoCountText } from '../deviations';
import { CONTROL_HEIGHT, ROW_LINE, SELECT } from './layout';
import { STATUS_ICONS, STATUS_TONES } from './status';

type StatusControlProps = {
  status: Status | undefined;
  /** "3.c", for the accessible name. */
  rowRef: string;
  onPick: (status: Status) => void;
};

/**
 * Segmented OK / NOK / N/A (brief §5.3) as three toggle buttons: the selected one is pressed, and
 * pressing it again clears the status. They are not tab stops; the keyboard sets the status on
 * the focused row (1/2/3), so Tab goes straight from the row to its comment.
 *
 * The app's segmented control (track, radius, type, raised hover), with two differences: the
 * chosen segment takes its status colour, in bold as on a finalised sheet, and the track fills
 * its cell at the row's control height, as the fields beside it (CONTROL_HEIGHT). So a segment is
 * 40 px on a tablet, as usual for a finger, but 28 px rather than 32 px on a desktop with a
 * mouse, where the track lines up with the row's 32 px fields and 90 rows stay compact.
 */
export function StatusControl({ status, rowRef, onPick }: StatusControlProps) {
  return (
    <div
      role="group"
      aria-label={`Status, row ${rowRef}`}
      className={clsx(
        'grid grid-cols-3 gap-0.5 rounded-lg bg-ink-100 p-0.5 ring-1 ring-ink-200 ring-inset',
        CONTROL_HEIGHT,
      )}
    >
      {STATUSES.map((option) => {
        const Icon = STATUS_ICONS[option];
        const selected = option === status;
        return (
          <button
            key={option}
            type="button"
            tabIndex={-1}
            aria-pressed={selected}
            onClick={() => onPick(option)}
            className={clsx(
              // A third of a 12rem column is too narrow for the usual px-3 around "✗ NOK".
              'inline-flex min-w-0 items-center justify-center gap-1 rounded-md px-1 text-sm font-medium transition-colors',
              selected
                ? clsx('font-semibold shadow-xs ring-1', STATUS_TONES[option])
                : 'text-ink-600 hover:bg-raised/60 hover:text-ink-900',
            )}
          >
            <Icon size={14} strokeWidth={selected ? 3 : 2} aria-hidden="true" />
            {STATUS_LABELS[option]}
          </button>
        );
      })}
    </div>
  );
}

/**
 * A list to pick from in a row: the browser's own select (its list, its keys, a phone's picker)
 * in the box of a dropdown, with the arrow drawn here. The browser's arrow takes the text's
 * colour, so it was gone with the hidden "Responsible" of an empty one.
 */
export function RowSelect({
  className,
  wrapperClassName,
  children,
  ...props
}: ComponentPropsWithoutRef<'select'> & {
  /** How the box sits in its cell ("flex-1"). */
  wrapperClassName?: string;
}) {
  return (
    <span className={clsx('relative block min-w-0', wrapperClassName)}>
      <select {...props} className={clsx(SELECT, CONTROL_HEIGHT, className)}>
        {children}
      </select>
      <ChevronDown
        size={16}
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-ink-500"
      />
    </span>
  );
}

/** A status as a symbol and its text, for read-only rows. */
export function StatusMark({ status }: { status: Status | undefined }) {
  if (!status) {
    return <span className="inline-flex h-8 items-center text-sm text-ink-500">No status</span>;
  }
  const Icon = STATUS_ICONS[status];
  return (
    <span
      className={clsx(
        'inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[0.8125rem] font-semibold ring-1 ring-inset',
        STATUS_TONES[status],
      )}
    >
      <Icon size={14} strokeWidth={3} aria-hidden="true" />
      {STATUS_LABELS[status]}
    </span>
  );
}

type GuideButtonProps = {
  guide: Guide;
  rowRef: string;
  onClick: () => void;
  /** Read-only rows: the button is the only way to the guide, so it is a Tab stop there. */
  inTabOrder?: boolean;
};

/**
 * Marks a row that has a guide (a camera when it has images, otherwise an info icon) and opens it
 * in the guide viewer. In an editable row it is not a tab stop (Tab goes row → comment → resp);
 * `G` on the row does the same as a click.
 */
export function GuideButton({ guide, rowRef, onClick, inTabOrder = false }: GuideButtonProps) {
  const images = guide.images.length;
  const Icon = images > 0 ? Camera : Info;
  const label = `Guide for row ${rowRef}${images > 0 ? ` (${imageCountText(images)})` : ''}`;
  return (
    <button
      type="button"
      tabIndex={inTabOrder ? undefined : -1}
      aria-label={label}
      aria-keyshortcuts={inTabOrder ? undefined : 'G'}
      title={inTabOrder ? label : `${label} · G`}
      onClick={onClick}
      className="flex size-11 shrink-0 items-center justify-center rounded-md text-brand-600 transition-colors hover:bg-brand-50 hover:text-brand-800 @min-[56rem]:pointer-fine:size-8"
    >
      <Icon size={16} aria-hidden="true" />
    </button>
  );
}

type PhotoCountProps = {
  /** Photos of the row's deviation. */
  count: number;
  rowRef: string;
  onClick: () => void;
};

/**
 * A NOK row's photos, which are added on the Deviations tab: "2 photos", or "Add photo" while it
 * has none. A click shows them there. Not a tab stop, like the guide icon (Tab goes row →
 * comment → resp); screen readers hear the count with the row's status.
 */
export function PhotoCount({ count, rowRef, onClick }: PhotoCountProps) {
  const Icon = count > 0 ? Camera : ImagePlus;
  const text = photoCountText(count) ?? 'Add photo';
  const label =
    count > 0
      ? `${text} of row ${rowRef}: show on the Deviations tab`
      : `Add a photo to row ${rowRef} on the Deviations tab`;
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      title={label}
      onClick={onClick}
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-md px-2 text-xs font-medium text-brand-700 transition-colors hover:bg-brand-50 hover:text-brand-800',
        CONTROL_HEIGHT,
      )}
    >
      <Icon size={15} aria-hidden="true" />
      {text}
    </button>
  );
}

/**
 * Under the heading of a section without checkpoints (published as a heading for ones still to be
 * written): one quiet line where its rows would be, in line with a row's text. Nothing in it
 * takes the focus, so the keyboard's row order and Tab pass it by.
 */
export function EmptySectionNote() {
  return (
    <p className={clsx(ROW_LINE, 'pl-11 text-sm leading-5 text-ink-500')}>
      No checkpoints in this section yet.
    </p>
  );
}
