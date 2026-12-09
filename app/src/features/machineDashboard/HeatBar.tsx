import { progressHeat } from '@modig/shared';
import clsx from 'clsx';
import { HEAT_BAR } from './heat';

/**
 * A progress bar whose colour says how far: red under a third, amber up to two thirds, green
 * beyond. `label` says what it measures ("Progress of Magellan#3"); the bar reads as
 * "45 of 100 done" to a screen reader, and the percent beside it is the caller's.
 */
export function HeatBar({
  done,
  total,
  label,
  className,
}: {
  done: number;
  total: number;
  label: string;
  className?: string;
}) {
  const width = total > 0 ? Math.min(100, (done / total) * 100) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={Math.min(done, total)}
      aria-valuetext={total > 0 ? `${done} of ${total} done` : 'Nothing to do yet'}
      className={clsx('overflow-hidden rounded-full bg-ink-200', className ?? 'h-2.5')}
    >
      <div
        className={clsx(
          'h-full rounded-full transition-[width]',
          HEAT_BAR[progressHeat(done, total)],
        )}
        // A sliver once anything is done, so a machine just started is not an empty bar.
        style={{ width: done > 0 ? `max(${width}%, 0.375rem)` : '0' }}
      />
    </div>
  );
}
