import type { DashboardTotals } from '@modig/shared';
import clsx from 'clsx';
import type { ReactNode } from 'react';
import { formatCount } from '../insights/format';

const TILE = 'rounded-lg border px-4 py-3';
const LABEL = 'text-xs font-medium';
const VALUE = 'mt-0.5 text-2xl font-semibold tracking-tight tabular-nums';
const UNIT = 'text-base font-medium text-ink-500';
const NOTE = 'text-xs';

/**
 * The headline numbers of the machines shown: how many are in work, how much of the assembly is
 * signed, the checks finalised, and the open deviations (red while there are any). Without the
 * assembly instructions (`assembly` false) there is no Assembly tile.
 */
export function DashboardTiles({
  totals,
  assembly,
}: {
  totals: DashboardTotals;
  assembly: boolean;
}) {
  const { machines, inWork, quality, final, deviations } = totals;
  const done = machines - inWork;
  const open = deviations.open > 0;
  return (
    <dl
      aria-label="All machines shown"
      className={clsx('grid grid-cols-2 gap-3', assembly ? 'xl:grid-cols-5' : 'xl:grid-cols-4')}
    >
      <Tile label="Machines in work" note={done === 0 ? 'none done yet' : `${done} done`}>
        {inWork}
        <span className={UNIT}> of {machines}</span>
      </Tile>
      {assembly && (
        <Tile
          label="Assembly"
          note={
            totals.assembly.percent === null
              ? 'no instructions'
              : `${formatCount(totals.assembly.signed)} of ${formatCount(totals.assembly.steps)} steps signed`
          }
        >
          {totals.assembly.percent === null ? (
            <span className="text-ink-400">—</span>
          ) : (
            <>
              {totals.assembly.percent}
              <span className={UNIT}> %</span>
            </>
          )}
        </Tile>
      )}
      <Tile label="Quality checks" note={checksNote(quality.inProgress)}>
        {quality.finalised}
        <span className={UNIT}> / {quality.total}</span>
      </Tile>
      <Tile
        label="Final inspections"
        note={[checksNote(final.inProgress), final.ready > 0 && `${final.ready} ready to start`]
          .filter(Boolean)
          .join(' · ')}
      >
        {final.finalised}
        <span className={UNIT}> / {final.total}</span>
      </Tile>
      <Tile
        label="Open deviations"
        tone={open ? 'nok' : undefined}
        className={clsx(assembly && 'col-span-2 xl:col-span-1')}
        note={
          open
            ? `on ${deviations.machines} ${deviations.machines === 1 ? 'machine' : 'machines'}`
            : 'none open'
        }
      >
        {deviations.open}
      </Tile>
    </dl>
  );
}

const checksNote = (inProgress: number) =>
  inProgress > 0 ? `finalised · ${inProgress} in progress` : 'finalised';

function Tile({
  label,
  note,
  tone,
  className,
  children,
}: {
  label: string;
  note: string;
  tone?: 'nok';
  className?: string;
  children: ReactNode;
}) {
  const nok = tone === 'nok';
  return (
    <div
      className={clsx(
        TILE,
        nok ? 'border-nok-border bg-nok-bg' : 'border-ink-200 bg-surface',
        className,
      )}
    >
      <dt className={clsx(LABEL, nok ? 'text-nok-fg' : 'text-ink-500')}>{label}</dt>
      <dd className={clsx(VALUE, nok ? 'text-nok-fg' : 'text-ink-900')}>{children}</dd>
      <dd className={clsx(NOTE, nok ? 'text-nok-fg' : 'text-ink-500')}>{note}</dd>
    </div>
  );
}
