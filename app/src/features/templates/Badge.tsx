import clsx from 'clsx';
import type { ReactNode } from 'react';

const TONES = {
  neutral: 'bg-ink-100 text-ink-600 ring-ink-200',
  /** Published. */
  ok: 'bg-ok-bg text-ok-fg ring-ok-border',
  /** Something for an admin to act on, e.g. unpublished changes. */
  brand: 'bg-brand-50 text-brand-700 ring-brand-200',
  /** Something still wrong, e.g. a machine's open deviations. */
  nok: 'bg-nok-bg text-nok-fg ring-nok-border',
} as const;

export function Badge({
  tone = 'neutral',
  children,
}: {
  tone?: keyof typeof TONES;
  children: ReactNode;
}) {
  return (
    <span
      className={clsx(
        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset',
        TONES[tone],
      )}
    >
      {children}
    </span>
  );
}

/** "1 quality check", "3 quality checks" or "No quality checks", on a machine's template. */
export function QualityChecksBadge({ count }: { count: number }) {
  return count === 0 ? (
    <Badge>No quality checks</Badge>
  ) : (
    <Badge tone="brand">{count === 1 ? '1 quality check' : `${count} quality checks`}</Badge>
  );
}

/** "1 instruction", "3 instructions" or "No instructions", on a machine's template. */
export function InstructionsBadge({ count }: { count: number }) {
  return count === 0 ? (
    <Badge>No instructions</Badge>
  ) : (
    <Badge tone="brand">{count === 1 ? '1 instruction' : `${count} instructions`}</Badge>
  );
}

/**
 * A machine template's final inspection in one badge: "Final inspection Rev 2", "Final inspection
 * not published" while its checklist is only a draft, or "No final inspection" when the template
 * has none (it needs none).
 */
export function FinalInspectionBadge({
  exists,
  revision,
}: {
  exists: boolean;
  revision: number | null;
}) {
  if (!exists) return <Badge>No final inspection</Badge>;
  return revision === null ? (
    <Badge>Final inspection not published</Badge>
  ) : (
    <Badge tone="ok">Final inspection Rev {revision}</Badge>
  );
}

/** "Rev 2" for a published document, else "Not published". */
export function PublishedBadge({ revision }: { revision: number | null }) {
  return revision === null ? <Badge>Not published</Badge> : <Badge tone="ok">Rev {revision}</Badge>;
}
