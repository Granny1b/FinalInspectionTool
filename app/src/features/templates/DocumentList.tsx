import clsx from 'clsx';
import { ChevronRight, Plus } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router';
import { Badge, PublishedBadge } from './Badge';

/** How many sections or tasks a row names before "+3 more". */
const PARTS_SHOWN = 8;

type Props = {
  /** Where it opens: its editor for admins, its latest revision for everyone else. */
  href: string;
  title: string;
  /** After the title's line, e.g. a quality check's department. */
  subtitle?: string;
  /** Before the title: a quality check's drag handle and its number in the order. */
  lead?: ReactNode;
  publishedRevision: number | null;
  /** Admins: the draft differs from the published revision. */
  unpublishedChanges: boolean;
  /** Its sections (a checklist) or tasks (an instruction), numbered on one line. */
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
  /** Its size and last edit, as columns at the end of the row. */
  stats: { label: string; value: string; title?: string }[];
  /** A row that can be dragged into another place. */
  itemRef?: (element: HTMLElement | null) => void;
  style?: CSSProperties;
  dragging?: boolean;
};

/**
 * One document kept under a machine template, as a row of its tab's list: an assembly
 * instruction, a quality check or the final inspection. All three tabs draw theirs with this, so
 * they read as one family: the title with its revision, what it consists of on one line under
 * it, and its size and last edit in columns that line up down the list. The whole row opens it.
 */
export function DocumentRow({
  href,
  title,
  subtitle,
  lead,
  publishedRevision,
  unpublishedChanges,
  parts,
  stats,
  itemRef,
  style,
  dragging,
}: Props) {
  const more = parts.titles.length - PARTS_SHOWN;
  const number = parts.number ?? ((index: number) => index + 1);
  return (
    <li
      ref={itemRef}
      style={style}
      // The title's link covers the row; the outline shows where keyboard focus is.
      className={clsx(
        'relative flex flex-wrap items-center gap-x-6 gap-y-2 bg-surface px-4 py-3 outline-brand-600 transition-colors first:rounded-t-lg last:rounded-b-lg hover:bg-ink-50 has-[a:focus-visible]:z-10 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2',
        dragging && 'z-20 opacity-90 shadow-lg ring-1 ring-brand-500/30',
      )}
    >
      <div className="flex min-w-0 flex-1 basis-72 items-start gap-2">
        {lead}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 className="min-w-0 text-sm font-semibold wrap-break-word text-ink-900">
              <Link to={href} className="outline-none after:absolute after:inset-0">
                {title}
              </Link>
            </h2>
            <PublishedBadge revision={publishedRevision} />
            {/* A draft never published is all unpublished: "Not published" says it. */}
            {unpublishedChanges && publishedRevision !== null && (
              <Badge tone="brand">Unpublished changes</Badge>
            )}
            {subtitle && <span className="text-sm text-ink-500">{subtitle}</span>}
          </div>
          {parts.titles.length > 0 ? (
            // One line, cut off where the row ends: the list is for finding a document, and its
            // own page has the rest.
            <ol aria-label={parts.label} className="mt-0.5 truncate text-sm text-ink-500">
              {parts.titles.slice(0, PARTS_SHOWN).map((part, index) => (
                <li
                  key={index}
                  className="inline not-first:before:mx-1.5 not-first:before:content-['·']"
                >
                  <span className="mr-1 font-medium text-ink-600 tabular-nums">
                    {number(index)}
                  </span>
                  <span>{part || parts.untitled}</span>
                </li>
              ))}
              {more > 0 && (
                <li className="inline before:mx-1.5 before:content-['·']">+{more} more</li>
              )}
            </ol>
          ) : (
            <p className="mt-0.5 text-sm text-ink-500">{parts.empty}</p>
          )}
        </div>
      </div>

      <div className="flex min-w-0 items-center gap-3">
        <dl className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-xs">
          {stats.map(({ label, value, title: tooltip }) => (
            // As wide for every row, so the columns line up down the list (on a phone they wrap).
            <div key={label} className="sm:w-18 sm:last:w-22">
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
        {/* The row is the link; this only shows that it opens. */}
        <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-ink-400" />
      </div>
    </li>
  );
}

/** The rows of a tab, as one list. */
export function DocumentList({ children }: { children: ReactNode }) {
  return (
    <ul className="divide-y divide-ink-200 rounded-lg border border-ink-200 bg-surface shadow-xs">
      {children}
    </ul>
  );
}

/** The dashed row after a tab's rows (those who write): another document of the tab's kind. */
export function NewDocumentRow({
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
    <li className="last:rounded-b-lg">
      <button
        type="button"
        onClick={onClick}
        className="flex min-h-12 w-full flex-wrap items-center gap-x-3 gap-y-0.5 rounded-b-lg px-4 py-2.5 text-left text-sm text-ink-600 transition-colors hover:bg-brand-50 hover:text-brand-800"
      >
        <span className="inline-flex items-center gap-2 font-semibold text-brand-700">
          <Plus size={16} aria-hidden="true" className="text-brand-600" />
          {label}
        </span>
        <span>{hint}</span>
      </button>
    </li>
  );
}
