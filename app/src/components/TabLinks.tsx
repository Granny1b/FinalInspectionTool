import clsx from 'clsx';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

/**
 * Tabs that are pages of their own (each has an address): a row of links under a line, the one
 * that is open underlined. `label` names the row for screen readers; the open one carries
 * `aria-current="page"`.
 */
export function TabLinks({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <nav aria-label={label} className={clsx('border-b border-ink-200', className)}>
      <ul className="-mb-px flex flex-wrap gap-x-6">{children}</ul>
    </nav>
  );
}

export function TabLink({
  to,
  current,
  children,
}: {
  to: string;
  current: boolean;
  children: ReactNode;
}) {
  return (
    <li>
      <Link
        to={to}
        aria-current={current ? 'page' : undefined}
        className={clsx(
          'inline-flex h-10 items-center gap-2 border-b-2 px-0.5 text-sm font-medium transition-colors',
          current
            ? 'border-brand-600 text-ink-900'
            : 'border-transparent text-ink-500 hover:border-ink-300 hover:text-ink-900',
        )}
      >
        {children}
      </Link>
    </li>
  );
}

/** How many a tab holds, as a small badge; "(n)" for screen readers. */
export function TabCount({ count }: { count: number | null }) {
  if (count === null) return null;
  return (
    <>
      <span
        aria-hidden="true"
        className={clsx(
          'inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums',
          count > 0
            ? 'bg-brand-50 text-brand-700 ring-1 ring-brand-200 ring-inset'
            : 'bg-ink-100 text-ink-600',
        )}
      >
        {count}
      </span>
      <span className="sr-only"> ({count})</span>
    </>
  );
}
