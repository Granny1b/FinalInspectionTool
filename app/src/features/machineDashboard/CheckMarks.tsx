import type { DashboardCheck } from '@modig/shared';
import clsx from 'clsx';
import { Check } from 'lucide-react';
import { checkTitle } from '../machines/model';
import { checkMark, type CheckMark } from './model';

const WORDS: Record<CheckMark, string> = {
  done: 'finalised',
  progress: 'in progress',
  none: 'not started',
};

/** One check at a glance: a green tick when finalised, a ring in progress, dashed before. */
export function CheckMarkDot({ mark }: { mark: CheckMark }) {
  return (
    <span
      aria-hidden="true"
      className={clsx(
        'flex size-5 shrink-0 items-center justify-center rounded-full',
        mark === 'done' && 'bg-ok-bg text-ok-fg ring-1 ring-ok-border ring-inset',
        mark === 'progress' && 'bg-brand-50 ring-2 ring-brand-500 ring-inset',
        mark === 'none' && 'border border-dashed border-ink-400',
      )}
    >
      {mark === 'done' && <Check size={12} strokeWidth={3} />}
      {mark === 'progress' && <span className="size-1.5 rounded-full bg-brand-600" />}
    </span>
  );
}

/**
 * A machine's checks of one kind in the order they are done, a mark each (the opened machine
 * names them). Read out as one sentence ("Pre start up finalised, Frame in progress"); "—" when
 * it has none.
 */
export function CheckMarks({ checks }: { checks: readonly DashboardCheck[] }) {
  if (checks.length === 0) return <span className="text-ink-400">—</span>;
  return (
    <span className="flex items-center gap-1">
      {checks.map((check) => (
        <CheckMarkDot key={check.id} mark={checkMark(check)} />
      ))}
      <span className="sr-only">
        {checks.map((check) => `${checkTitle(check)} ${WORDS[checkMark(check)]}`).join(', ')}
      </span>
    </span>
  );
}
