import {
  diffWords,
  GUIDE_VERDICT_LABELS,
  QUALITY_VERDICT_LABELS,
  type FieldDiff,
  type GuideImage,
  type ImageChange,
  type ImageDiff,
  type RowDiff,
  type SectionDiff,
  type TemplateDiff,
  type TemplateKind,
} from '@modig/shared';
import clsx from 'clsx';
import { ImageOff } from 'lucide-react';
import { Fragment, useMemo, type ReactNode } from 'react';
import { useImageUrl } from '../../lib/images';
import { shownImageId } from '../annotate/photos';
import { Badge } from '../templates/Badge';
import { count, NOUNS, unmatchedEntries } from './summary';

type Side = 'before' | 'after';

type Props = {
  diff: TemplateDiff;
  /** What each column is: "Rev 3", "Draft". */
  beforeLabel: string;
  afterLabel: string;
  /** Under each column's name: who published or saved it, and when. */
  beforeDetail?: string | undefined;
  afterDetail?: string | undefined;
  /** Rows and sections without a change are shown too. */
  showUnchanged: boolean;
};

/**
 * Two versions of a document side by side: the older on the left, the newer on the right, a row
 * of the document to a line. What was taken out is struck through in red on the left, what was
 * put in is underlined in green on the right; a row on one side only fills its side.
 */
export function CompareView({
  diff,
  beforeLabel,
  afterLabel,
  beforeDetail,
  afterDetail,
  showUnchanged,
}: Props) {
  const nouns = NOUNS[diff.kind];
  const sections = showUnchanged
    ? diff.sections
    : diff.sections.filter((section) => section.change !== 'same');
  const hiddenSections = diff.sections.length - sections.length;
  const front = showUnchanged ? diff.front : diff.front.filter((field) => field.changed);

  return (
    <div className="overflow-hidden rounded-lg border border-ink-200 bg-surface">
      {/* The two columns' names stay in view while the document scrolls under them. */}
      <div
        aria-hidden="true"
        className="sticky top-14 z-10 hidden grid-cols-2 border-b border-ink-200 bg-ink-50 text-sm md:grid lg:top-0"
      >
        <ColumnHead label={beforeLabel} detail={beforeDetail} />
        <ColumnHead label={afterLabel} detail={afterDetail} className="border-l border-ink-200" />
      </div>

      {front.length > 0 && (
        <section aria-label="Front page">
          <SectionBand>
            <span className="font-semibold text-ink-900">Front page</span>
          </SectionBand>
          <Line
            before={<FieldList fields={front} side="before" plain />}
            after={<FieldList fields={front} side="after" plain />}
            beforeLabel={beforeLabel}
            afterLabel={afterLabel}
          />
        </section>
      )}

      {sections.map((section) => (
        <SectionBlock
          key={section.id}
          section={section}
          kind={diff.kind}
          showUnchanged={showUnchanged}
          beforeLabel={beforeLabel}
          afterLabel={afterLabel}
        />
      ))}

      {hiddenSections > 0 && (
        <p className="border-t border-ink-200 px-4 py-3 text-xs text-ink-500">
          {count(hiddenSections, nouns.section, nouns.sections)} without changes{' '}
          {hiddenSections === 1 ? 'is' : 'are'} not shown.
        </p>
      )}
    </div>
  );
}

function ColumnHead({
  label,
  detail,
  className,
}: {
  label: string;
  detail?: string | undefined;
  className?: string;
}) {
  return (
    <div className={clsx('min-w-0 px-4 py-2.5', className)}>
      <p className="font-semibold text-ink-900">{label}</p>
      {detail && <p className="truncate text-xs text-ink-500">{detail}</p>}
    </div>
  );
}

function SectionBand({ children, tone }: { children: ReactNode; tone?: 'added' | 'removed' }) {
  return (
    <div
      className={clsx(
        'flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-ink-200 px-4 py-2.5 text-sm',
        tone === 'added' ? 'bg-ok-bg' : tone === 'removed' ? 'bg-nok-bg' : 'bg-ink-50',
      )}
    >
      {children}
    </div>
  );
}

/** One line of the comparison: the older version's cell and the newer one's. */
function Line({
  before,
  after,
  beforeLabel,
  afterLabel,
  beforeTone,
  afterTone,
}: {
  before: ReactNode;
  after: ReactNode;
  beforeLabel: string;
  afterLabel: string;
  beforeTone?: 'removed' | 'none';
  afterTone?: 'added' | 'none';
}) {
  const cell = 'min-w-0 px-4 py-3';
  return (
    <div className="grid grid-cols-1 border-t border-ink-100 md:grid-cols-2">
      <div
        className={clsx(
          cell,
          beforeTone === 'removed' && 'bg-nok-bg',
          beforeTone === 'none' && 'bg-ink-50 max-md:hidden',
        )}
      >
        {/* Below the width of two columns the cells stack: each then says which version it is. */}
        {beforeTone !== 'none' && <StackLabel>{beforeLabel}</StackLabel>}
        {before}
      </div>
      <div
        className={clsx(
          cell,
          'border-ink-100 max-md:border-t md:border-l',
          afterTone === 'added' && 'bg-ok-bg',
          afterTone === 'none' && 'bg-ink-50 max-md:hidden',
        )}
      >
        {afterTone !== 'none' && <StackLabel>{afterLabel}</StackLabel>}
        {after}
      </div>
    </div>
  );
}

function StackLabel({ children }: { children: ReactNode }) {
  return (
    <p className="mb-1 text-[0.6875rem] font-medium tracking-wide text-ink-500 uppercase md:hidden">
      {children}
    </p>
  );
}

function SectionBlock({
  section,
  kind,
  showUnchanged,
  beforeLabel,
  afterLabel,
}: {
  section: SectionDiff;
  kind: TemplateKind;
  showUnchanged: boolean;
  beforeLabel: string;
  afterLabel: string;
}) {
  const nouns = NOUNS[kind];
  const rows = showUnchanged
    ? section.rows
    : section.rows.filter((row) => row.change !== 'same' || row.moved);
  const hidden = section.rows.length - rows.length;
  const side = section.after ?? section.before;
  const title = (text: string) => text.trim() || `Untitled ${nouns.section}`;
  return (
    <section aria-label={side ? `${side.number}. ${title(side.title)}` : undefined}>
      <SectionBand
        tone={
          section.change === 'added'
            ? 'added'
            : section.change === 'removed'
              ? 'removed'
              : undefined
        }
      >
        {section.titleChanged && section.before && section.after ? (
          <span className="font-semibold text-ink-900">
            <span className="tabular-nums">{section.after.number}.</span>{' '}
            <del className="bg-nok-bg text-nok-fg decoration-nok-fg/60">
              {title(section.before.title)}
            </del>{' '}
            <ins className="bg-ok-bg text-ok-fg underline decoration-ok-fg/60 underline-offset-2">
              {title(section.after.title)}
            </ins>
          </span>
        ) : (
          side && (
            <span className="font-semibold text-ink-900">
              <span className="tabular-nums">{side.number}.</span> {title(side.title)}
            </span>
          )
        )}
        {section.change === 'added' && <Badge tone="ok">Added</Badge>}
        {section.change === 'removed' && <Badge tone="nok">Removed</Badge>}
        {section.titleChanged && <Badge tone="brand">Renamed</Badge>}
        {section.moved && section.before && (
          <Badge>
            Moved: was {nouns.section} {section.before.number}
          </Badge>
        )}
      </SectionBand>
      {rows.map((row) => (
        <RowLine
          key={row.id}
          row={row}
          kind={kind}
          beforeLabel={beforeLabel}
          afterLabel={afterLabel}
        />
      ))}
      {section.rows.length === 0 && (
        <p className="border-t border-ink-100 px-4 py-3 text-xs text-ink-500">
          No {nouns.rows} in this {nouns.section}.
        </p>
      )}
      {hidden > 0 && (
        <p className="border-t border-ink-100 px-4 py-2 text-xs text-ink-500">
          {count(hidden, `unchanged ${nouns.row}`, `unchanged ${nouns.rows}`)} not shown.
        </p>
      )}
    </section>
  );
}

function RowLine({
  row,
  kind,
  beforeLabel,
  afterLabel,
}: {
  row: RowDiff;
  kind: TemplateKind;
  beforeLabel: string;
  afterLabel: string;
}) {
  const badges = (
    <>
      {row.change === 'changed' && <Badge tone="brand">Changed</Badge>}
      {row.change === 'added' && <Badge tone="ok">Added</Badge>}
      {row.change === 'removed' && <Badge tone="nok">Removed</Badge>}
      {row.moved &&
        (row.movedFrom !== undefined ? (
          <Badge>Moved from “{row.movedFrom.trim() || 'Untitled'}”</Badge>
        ) : (
          <Badge>Moved: was {row.before?.ref}</Badge>
        ))}
    </>
  );
  const cell = (side: Side) => {
    const shown = row[side];
    if (!shown) return null;
    // The badges go with the newer version, or with the only one there is.
    const withBadges = side === 'after' || !row.after;
    return (
      <div className="flex gap-3" data-compare-row={row.change} data-side={side}>
        <span className="w-10 shrink-0 pt-px text-sm font-semibold text-brand-700 tabular-nums">
          {shown.ref}
        </span>
        <div className="min-w-0 flex-1 space-y-2">
          {withBadges && (row.change !== 'same' || row.moved) && (
            <div className="flex flex-wrap gap-1.5">{badges}</div>
          )}
          <FieldList fields={row.fields} side={side} />
          <ImageRow images={row.images} side={side} kind={kind} />
        </div>
      </div>
    );
  };
  return (
    <Line
      before={cell('before')}
      after={cell('after')}
      beforeLabel={beforeLabel}
      afterLabel={afterLabel}
      beforeTone={row.change === 'removed' ? 'removed' : row.before ? undefined : 'none'}
      afterTone={row.change === 'added' ? 'added' : row.after ? undefined : 'none'}
    />
  );
}

/**
 * A row's fields on one side. Its text comes first, as the row reads; the rest under small
 * labels. `plain`: every field under its label (the front page has no main text).
 */
function FieldList({
  fields,
  side,
  plain = false,
}: {
  fields: FieldDiff[];
  side: Side;
  plain?: boolean;
}) {
  const shown = fields.filter((field) => field[side].length > 0);
  if (shown.length === 0) return null;
  const main = plain ? undefined : shown.find((field) => field.key === 'text');
  const rest = shown.filter((field) => field !== main);
  return (
    <>
      {main && (
        <p className="text-sm leading-6 font-medium wrap-break-word whitespace-pre-line text-ink-900">
          <FieldValue field={main} side={side} />
        </p>
      )}
      {rest.length > 0 && (
        <dl className="space-y-1.5">
          {rest.map((field) => (
            <div key={field.key}>
              <dt className="text-[0.6875rem] font-medium tracking-wide text-ink-500 uppercase">
                {field.label}
              </dt>
              <dd className="text-sm leading-6 wrap-break-word whitespace-pre-line text-ink-800">
                <FieldValue field={field} side={side} />
              </dd>
            </div>
          ))}
        </dl>
      )}
    </>
  );
}

const DEL = 'rounded-sm bg-nok-bg text-nok-fg line-through decoration-nok-fg/60';
const INS = 'rounded-sm bg-ok-bg text-ok-fg underline decoration-ok-fg/60 underline-offset-2';

/** What only this side has: struck through on the older side, underlined on the newer. */
function Marked({ side, children }: { side: Side; children: ReactNode }) {
  return side === 'before' ? (
    <del className={DEL}>{children}</del>
  ) : (
    <ins className={INS}>{children}</ins>
  );
}

function FieldValue({ field, side }: { field: FieldDiff; side: Side }) {
  const other = side === 'before' ? field.after : field.before;
  const own = field[side];
  // Word by word only where both sides have the text: otherwise all of it is new, or gone.
  const words = useMemo(
    () =>
      !field.list && field.changed && own.length > 0 && other.length > 0
        ? diffWords(field.before[0] ?? '', field.after[0] ?? '')[side]
        : null,
    [field, side, own.length, other.length],
  );
  if (!field.changed) return <>{field.list ? <Entries values={own} /> : own[0]}</>;
  if (field.list) {
    const unmatched = unmatchedEntries(own, other);
    // Changed, and every entry has its match on the other side: only the order differs.
    const reordered = own.length === other.length && !unmatched.includes(true) && own.length > 0;
    return (
      <>
        <Entries
          values={own}
          mark={(value, index) => (unmatched[index] ? <Marked side={side}>{value}</Marked> : value)}
        />
        {reordered && side === 'after' && (
          <p className="mt-0.5 text-xs text-ink-500">The same entries, in a new order.</p>
        )}
      </>
    );
  }
  if (!words) return <Marked side={side}>{own[0]}</Marked>;
  return (
    <>
      {words.map((part, index) =>
        part.changed ? (
          <Marked key={index} side={side}>
            {part.text}
          </Marked>
        ) : (
          <Fragment key={index}>{part.text}</Fragment>
        ),
      )}
    </>
  );
}

/** A list's entries, one to a line. */
function Entries({
  values,
  mark = (value) => value,
}: {
  values: string[];
  mark?: (value: string, index: number) => ReactNode;
}) {
  return (
    <ul className="space-y-0.5">
      {values.map((value, index) => (
        <li key={index}>{mark(value, index)}</li>
      ))}
    </ul>
  );
}

const IMAGE_CHANGES: Record<ImageChange, string> = {
  verdict: 'marked differently',
  markup: 'drawn on',
  caption: 'caption changed',
  order: 'moved',
};

/** A row's pictures on one side, each saying what became of it. */
function ImageRow({ images, side, kind }: { images: ImageDiff[]; side: Side; kind: TemplateKind }) {
  const shown = images.filter((image) => image[side]);
  if (shown.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Pictures">
      {shown.map((image) => (
        <li key={image.imageId}>
          <Thumb image={image[side]!} diff={image} kind={kind} />
        </li>
      ))}
    </ul>
  );
}

function Thumb({ image, diff, kind }: { image: GuideImage; diff: ImageDiff; kind: TemplateKind }) {
  const url = useImageUrl(shownImageId(image));
  const verdict = (kind === 'quality' ? QUALITY_VERDICT_LABELS : GUIDE_VERDICT_LABELS)[
    image.verdict
  ];
  const what =
    diff.change === 'added'
      ? 'New'
      : diff.change === 'removed'
        ? 'Removed'
        : diff.change === 'changed'
          ? diff.what.map((change) => IMAGE_CHANGES[change]).join(', ')
          : null;
  const label = `Picture, ${verdict.toLowerCase()}${what ? `: ${what.toLowerCase()}` : ''}`;
  const frame = clsx(
    'flex h-16 w-[5.25rem] items-center justify-center overflow-hidden rounded-md bg-ink-100 ring-2',
    diff.change === 'added'
      ? 'ring-ok-fg'
      : diff.change === 'removed'
        ? 'ring-nok-fg'
        : diff.change === 'changed'
          ? 'ring-brand-600'
          : 'ring-transparent',
  );
  return (
    <figure className="w-[5.25rem]">
      {url.data ? (
        <a
          href={url.data}
          target="_blank"
          rel="noreferrer"
          className={frame}
          title={`${label}. Opens the picture.`}
        >
          <img src={url.data} alt={label} loading="lazy" className="size-full object-cover" />
        </a>
      ) : (
        <span className={frame} role="img" aria-label={label}>
          {url.isError && <ImageOff size={16} aria-hidden="true" className="text-ink-500" />}
        </span>
      )}
      <figcaption className="mt-1 text-[0.6875rem] leading-4 text-ink-600">
        {what ? (
          <span
            className={clsx(
              'font-medium',
              diff.change === 'added' && 'text-ok-fg',
              diff.change === 'removed' && 'text-nok-fg',
              diff.change === 'changed' && 'text-brand-700',
            )}
          >
            {what}
          </span>
        ) : (
          verdict
        )}
      </figcaption>
    </figure>
  );
}
