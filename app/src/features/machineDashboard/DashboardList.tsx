import type { MachineModel } from '@modig/shared';
import clsx from 'clsx';
import { ChevronDown, Hourglass } from 'lucide-react';
import { Link } from 'react-router';
import { modelName } from '../../lib/useSettings';
import { MachineStatusBadge } from '../machines/MachineStatus';
import { CheckMarks } from './CheckMarks';
import { HEAT_TEXT } from './heat';
import { HeatBar } from './HeatBar';
import { agoText, OPENED_STATE, type DashboardRow } from './model';

type Props = {
  rows: DashboardRow[];
  models: MachineModel[] | undefined;
  /** Whether the installation uses assembly instructions (Settings): their column. */
  assembly: boolean;
  /** The address that opens a machine: the page's own, with the machine in it. */
  openHref: (machineId: string) => string;
  now: Date;
};

const HEAD = 'px-3 py-2.5 font-medium whitespace-nowrap';
const CELL = 'px-3 py-3';
/** Columns that need a wider list: the assembly, the last activity; the status of its own. */
const WIDE = 'hidden @4xl:table-cell';
const STATUS = 'hidden @5xl:table-cell';
/** The Machine ID's link covers the row; the outline shows where keyboard focus is. */
const ROW_LINK = 'font-medium text-ink-900 outline-none after:absolute after:inset-0';
const ROW =
  'relative -outline-offset-2 outline-brand-600 transition-colors hover:bg-ink-50 has-[a:focus-visible]:outline-2';

/**
 * The machines, one row each: status, the progress bar in its heat colour with the percent,
 * assembly signed, a mark per check, open deviations and when it was last worked on. The whole
 * row opens the machine. A table where there is room for one; on a phone a card per machine
 * with the bar, the status and the open deviations. Each layout is hidden in the other, so only
 * one of them is read out.
 *
 * What fits is decided by the width of the list itself (a container query), not of the window:
 * beside the sidebar a laptop's list is narrower than a tablet's. The narrowest table has the
 * machine with its status, the bar, the checks and the open deviations; wider, the assembly and
 * the last activity get their columns, and widest the status its own.
 */
export function DashboardList({ rows, models, assembly, openHref, now }: Props) {
  return (
    <div className="@container overflow-x-auto rounded-lg border border-ink-200 bg-surface">
      <table className="hidden w-full text-left text-sm @2xl:table">
        <thead className="border-b border-ink-200 bg-ink-50 text-xs text-ink-500">
          <tr>
            <th scope="col" className={clsx(HEAD, 'pl-4')}>
              Machine
            </th>
            <th scope="col" className={clsx(HEAD, STATUS)}>
              Status
            </th>
            <th scope="col" className={clsx(HEAD, 'w-[24%]')}>
              Progress
            </th>
            {assembly && (
              <th scope="col" className={clsx(HEAD, WIDE, 'text-right')}>
                Assembly
              </th>
            )}
            <th scope="col" className={HEAD}>
              Quality checks
            </th>
            <th scope="col" className={clsx(HEAD, 'text-center')}>
              Final
            </th>
            <th scope="col" className={clsx(HEAD, 'text-right')}>
              <abbr title="Open deviations" className="no-underline">
                Open dev.
              </abbr>
            </th>
            <th scope="col" className={clsx(HEAD, WIDE, 'text-right')}>
              Last activity
            </th>
            <th scope="col" className={clsx(WIDE, 'w-10 pr-3')}>
              <span className="sr-only">Opens the machine</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-100">
          {rows.map((row) => {
            const { entry } = row;
            const { open } = entry.progress.deviations;
            const finalised = row.quality.filter((check) => check.state === 'finalised').length;
            return (
              <tr key={entry.id} className={ROW}>
                <td className="max-w-56 py-3 pr-3 pl-4">
                  <Link
                    to={openHref(entry.id)}
                    state={OPENED_STATE}
                    aria-haspopup="dialog"
                    className={clsx(ROW_LINK, 'line-clamp-2 wrap-anywhere')}
                  >
                    {entry.machineName}
                  </Link>
                  <div className="text-xs whitespace-nowrap text-ink-500">
                    {`${modelName(models, entry.modelCode)}\u00a0· S/N\u00a0${entry.serialNumber}`}
                  </div>
                  <div className="mt-1.5 @5xl:hidden">
                    <MachineStatusBadge progress={entry.progress} />
                  </div>
                </td>
                <td className={clsx(CELL, STATUS)}>
                  <MachineStatusBadge progress={entry.progress} />
                </td>
                <td className={CELL}>
                  <Progress row={row} />
                </td>
                {assembly && (
                  <td className={clsx(CELL, WIDE, 'text-right text-ink-700 tabular-nums')}>
                    {row.assembly ? (
                      `${row.assembly.percent}%`
                    ) : (
                      <span className="text-ink-400">—</span>
                    )}
                  </td>
                )}
                <td className={CELL}>
                  <div className="flex items-center gap-2">
                    <CheckMarks checks={row.quality} />
                    {row.quality.length > 0 && (
                      <span className="text-xs text-ink-500 tabular-nums">
                        {finalised}/{row.quality.length}
                      </span>
                    )}
                  </div>
                </td>
                <td className={CELL}>
                  <div className="flex justify-center">
                    <CheckMarks checks={row.final} />
                  </div>
                </td>
                <td
                  className={clsx(
                    CELL,
                    'text-right tabular-nums',
                    open > 0 ? 'font-semibold text-nok-fg' : 'text-ink-400',
                  )}
                >
                  {open}
                </td>
                <td
                  className={clsx(CELL, WIDE, 'text-right text-xs whitespace-nowrap text-ink-600')}
                >
                  <LastActivity row={row} now={now} />
                </td>
                <td className={clsx(WIDE, 'pr-3 text-ink-400')}>
                  <ChevronDown size={18} aria-hidden="true" />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <ul className="divide-y divide-ink-100 @2xl:hidden">
        {rows.map((row) => {
          const { entry } = row;
          const { open } = entry.progress.deviations;
          return (
            <li key={entry.id} className={clsx(ROW, 'px-4 py-3.5')}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link
                    to={openHref(entry.id)}
                    state={OPENED_STATE}
                    aria-haspopup="dialog"
                    className={clsx(ROW_LINK, 'line-clamp-2 wrap-anywhere')}
                  >
                    {entry.machineName}
                  </Link>
                  <p className="text-xs text-ink-500">
                    {`${modelName(models, entry.modelCode)}\u00a0· S/N\u00a0${entry.serialNumber}`}
                  </p>
                </div>
                <ChevronDown size={18} aria-hidden="true" className="mt-0.5 text-ink-400" />
              </div>
              <div className="mt-2">
                <Progress row={row} />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <MachineStatusBadge progress={entry.progress} />
                {open > 0 && <span className="text-xs font-semibold text-nok-fg">{open} open</span>}
                <span className="ml-auto text-xs text-ink-600">
                  <LastActivity row={row} now={now} />
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The bar and its percent in the same heat colour; "—" for a machine with nothing to do yet. */
function Progress({ row }: { row: DashboardRow }) {
  const { done, total, percent } = row.overall;
  return (
    <div className="flex items-center gap-3">
      <HeatBar
        done={done}
        total={total}
        label={`Progress of ${row.entry.machineName}`}
        className="h-2.5 min-w-16 flex-1"
      />
      <span
        className={clsx(
          'w-11 text-right text-sm font-semibold tabular-nums',
          percent === null ? 'text-ink-400' : HEAT_TEXT[row.heat],
        )}
      >
        {percent === null ? '—' : `${percent}%`}
      </span>
    </div>
  );
}

/**
 * "Today", "3 d ago"; marked with an hourglass when the machine has been quiet for a week (the
 * legend under the list says so: the row's link covers it, so it can have no tooltip).
 */
function LastActivity({ row, now }: { row: DashboardRow; now: Date }) {
  const text = row.lastActivity ? agoText(row.lastActivity, now) : 'Not started';
  if (!row.quiet) return text;
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-ink-100 px-2 py-0.5 font-medium text-ink-800 ring-1 ring-ink-300 ring-inset">
      <Hourglass size={12} aria-hidden="true" />
      {text}
      <span className="sr-only"> (quiet for a week or more)</span>
    </span>
  );
}
