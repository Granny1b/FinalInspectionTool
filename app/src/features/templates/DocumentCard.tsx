import clsx from 'clsx';
import { Plus } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router';
import { buttonClasses } from '../../components/buttonClasses';
import { Badge, PublishedBadge } from './Badge';

/** How many sections or tasks a card names before "+3 more". */
const PARTS_SHOWN = 8;

type Props = {
  /** Where it opens: its editor for admins, its latest revision for everyone else. */
  href: string;
  title: string;
  /** Under the title, e.g. a quality check's department. */
  subtitle?: string;
  /** Before the title: a quality check's drag handle and its number in the order. */
  lead?: ReactNode;
  publishedRevision: number | null;
  /** Admins: the draft differs from the published revision. */
  unpublishedChanges: boolean;
  /** Its sections (a checklist) or tasks (an instruction), as numbered chips. */
  parts: {
    label: string;
    titles: readonly string[];
    /** A part without a title, "Untitled section". */
    untitled: string;
    /** Said when there is none, "No sections yet." */
    empty: string;
    /** A part's number from its index; 1, 2, 3 unless given. */
    number?: (index: number) => string | number;
  };
  /** The title's heading: 2 on a template's tab, 3 where the cards sit under a heading. */
  headingLevel?: 2 | 3;
  /** Its size and last edit, along the bottom. */
  stats: { label: string; value: string; title?: string }[];
  /** A card that can be dragged into another place. */
  itemRef?: (element: HTMLElement | null) => void;
  style?: CSSProperties;
  dragging?: boolean;
};

/**
 * One document kept under a machine template, as a card: an assembly instruction, a quality check
 * or the final inspection. All three tabs draw theirs with this, so they read as one family: the
 * title and its revision on top, what it consists of as numbered chips, its size and last edit
 * along the bottom. The whole card opens it.
 */
export function DocumentCard({
  href,
  title,
  subtitle,
  lead,
  publishedRevision,
  unpublishedChanges,
  parts,
  headingLevel = 2,
  stats,
  itemRef,
  style,
  dragging,
}: Props) {
  const more = parts.titles.length - PARTS_SHOWN;
  const number = parts.number ?? ((index: number) => index + 1);
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <li
      ref={itemRef}
      style={style}
      // The title's link covers the card; the outline shows where keyboard focus is.
      className={clsx(
        'relative flex flex-col gap-4 rounded-lg border border-ink-200 bg-surface p-5 shadow-xs outline-brand-600 transition-colors hover:border-ink-300 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2',
        dragging && 'z-20 opacity-80 shadow-lg ring-1 ring-brand-500/30',
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="flex min-w-0 items-start gap-2">
          {lead}
          <div className="min-w-0">
            <Heading className="text-base font-semibold wrap-break-word text-ink-900">
              <Link to={href} className="outline-none after:absolute after:inset-0">
                {title}
              </Link>
            </Heading>
            {subtitle && <p className="mt-0.5 text-sm text-ink-500">{subtitle}</p>}
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <PublishedBadge revision={publishedRevision} />
          {/* A draft never published is all unpublished: "Not published" says it. */}
          {unpublishedChanges && publishedRevision !== null && (
            <Badge tone="brand">Unpublished changes</Badge>
          )}
        </div>
      </div>

      {parts.titles.length > 0 ? (
        <ol aria-label={parts.label} className="flex flex-wrap gap-1.5">
          {parts.titles.slice(0, PARTS_SHOWN).map((part, index) => (
            <li
              key={index}
              className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-md bg-ink-100 px-2.5 text-sm text-ink-800"
            >
              <span className="font-semibold tabular-nums">{number(index)}</span>
              <span className="truncate">{part || parts.untitled}</span>
            </li>
          ))}
          {more > 0 && (
            <li className="inline-flex h-7 items-center px-1 text-sm text-ink-500">+{more} more</li>
          )}
        </ol>
      ) : (
        <p className="text-sm text-ink-500">{parts.empty}</p>
      )}

      <div className="mt-auto flex flex-wrap items-end justify-between gap-3 border-t border-ink-100 pt-3">
        <dl className="flex flex-wrap gap-x-6 gap-y-2 text-xs">
          {stats.map(({ label, value, title: tooltip }) => (
            <div key={label}>
              <dt className="text-ink-500">{label}</dt>
              <dd
                className="mt-0.5 text-sm font-semibold whitespace-nowrap text-ink-900 tabular-nums"
                title={tooltip}
              >
                {value}
              </dd>
            </div>
          ))}
        </dl>
        {/* The card is the link; this only shows it, so it is no second stop. */}
        <span aria-hidden="true" className={buttonClasses('secondary', 'h-8')}>
          Open
        </span>
      </div>
    </li>
  );
}

/** The cards of a tab: two beside each other where there is room. */
export function DocumentCards({ children }: { children: ReactNode }) {
  return <ul className="grid gap-4 lg:grid-cols-2">{children}</ul>;
}

/** The dashed card after a tab's cards (admins): another document of the tab's kind. */
export function NewDocumentCard({
  label,
  hint,
  onClick,
}: {
  /** "New quality check". */
  label: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="flex size-full min-h-44 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-ink-400 p-5 text-center text-ink-600 transition-colors hover:border-brand-500 hover:bg-brand-50 hover:text-brand-800"
      >
        <Plus size={24} aria-hidden="true" className="text-brand-600" />
        <span className="font-semibold text-brand-700">{label}</span>
        <span className="max-w-64 text-sm">{hint}</span>
      </button>
    </li>
  );
}
