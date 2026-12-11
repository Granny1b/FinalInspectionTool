import {
  assemblyTotals,
  compareLogEntries,
  type DashboardAssembly,
  type DashboardCheck,
  deviationDescription,
  type DeviationLogEntry,
  type InspectionKind,
  type MachineAssemblySummary,
  type MachineModel,
} from '@modig/shared';
import clsx from 'clsx';
import { ArrowUpRight, Check, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Button, ButtonLink } from '../../components/Button';
import { errorMessage } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import { modelName } from '../../lib/useSettings';
import { deviationsTabHref, LOG_PATHS } from '../deviationLog/model';
import { useDeviationLog } from '../deviationLog/queries';
import { SeverityBadge } from '../inspections/DeviationCard';
import { inspectionHref } from '../inspections/listFilter';
import { machineAssemblyHref, useMachineAssemblies } from '../machineAssembly/queries';
import { MachineStatusBadge } from '../machines/MachineStatus';
import { checkTitle, machineHref } from '../machines/model';
import { Badge } from '../templates/Badge';
import { CheckMarkDot } from './CheckMarks';
import { HEAT_TEXT } from './heat';
import { HeatBar } from './HeatBar';
import { agoText, checkMark, daysSince, openText, type DashboardRow } from './model';

type Props = {
  row: DashboardRow;
  models: MachineModel[] | undefined;
  /** Whether the installation uses assembly instructions (Settings). */
  assembly: boolean;
  /** Where it is among the machines shown: "4 of 9". */
  position: number;
  count: number;
  /** The machines before and after it in the list; undefined at either end. */
  onPrevious?: () => void;
  onNext?: () => void;
  onClose: () => void;
  now: Date;
};

/**
 * One machine, opened over nearly the whole window: how far it has come in one bar, then every
 * assembly instruction task by task, every quality check and the final inspection, and its open
 * deviations. Only to read: each part links to where the work is done. The list stays behind
 * it, so closing it (the button, Escape, a click beside it, or Back) is where one was; the
 * arrows (or the left and right keys) go to the machine before or after it in the list.
 */
export function OpenedMachine({
  row,
  models,
  assembly,
  position,
  count,
  onPrevious,
  onNext,
  onClose,
  now,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const { entry, overall } = row;
  const { quality, deviations } = entry.progress;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    // Focus starts on Close rather than on the first button (Previous machine): Enter or Space
    // straight after opening goes back to the list, not to another machine.
    closeRef.current?.focus();
  }, []);

  // Going to another machine keeps the dialog, and the focus on the arrow that was pressed, so
  // it can be pressed again. What had the focus can be gone with the change: at either end the
  // arrow is switched off, and a link in the panels goes with its machine. Focus then moves to
  // Close rather than to the page behind, where the dialog's keys no longer arrive. Browsers
  // differ in when a button that is switched off loses the focus (at once, at the next frame,
  // or never), so both are looked for: still on it, or already outside the dialog. In the same
  // commit, so no key falls in between.
  const previousOff = !onPrevious;
  const nextOff = !onNext;
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog?.open) return;
    const active = document.activeElement;
    const lost = !dialog.contains(active);
    const switchedOff = active instanceof HTMLButtonElement && active.disabled;
    if (lost || switchedOff) closeRef.current?.focus();
  }, [entry.id, previousOff, nextOff]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      // A click on the backdrop lands on the dialog itself: everything in it is inside the frame.
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      onKeyDown={(event) => {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        if (event.key === 'ArrowLeft') onPrevious?.();
        if (event.key === 'ArrowRight') onNext?.();
      }}
      className={clsx(
        'm-auto h-[calc(100dvh-1.5rem)] max-h-none w-[min(110rem,calc(100vw-1.5rem))] max-w-none',
        'sm:h-[calc(100dvh-3rem)] sm:w-[min(110rem,calc(100vw-3rem))]',
        'overflow-hidden rounded-xl border border-ink-200 bg-canvas p-0 text-ink-900 shadow-xl',
        'backdrop:bg-scrim/40 dark:border-ink-300 dark:backdrop:bg-scrim/70',
      )}
    >
      <div className="flex h-full min-h-0 flex-col">
        <header className="border-b border-ink-200 bg-surface px-5 py-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <div className="min-w-0 flex-1 basis-64">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h2
                  id={titleId}
                  className="text-xl font-semibold tracking-tight wrap-anywhere text-ink-900"
                >
                  {entry.machineName}
                </h2>
                <MachineStatusBadge progress={entry.progress} />
              </div>
              <p className="mt-0.5 text-sm text-ink-500">
                {modelName(models, entry.modelCode)} · S/N {entry.serialNumber} ·{' '}
                {row.lastActivity
                  ? `last activity ${formatDateTime(row.lastActivity)}`
                  : 'nothing signed or filled in yet'}
              </p>
            </div>
            <div className="flex items-center gap-2 max-sm:w-full">
              <span className="mr-1 text-xs whitespace-nowrap text-ink-500 tabular-nums">
                {position} of {count}
              </span>
              <Button
                variant="secondary"
                aria-label="Previous machine"
                className="px-2.5"
                disabled={!onPrevious}
                onClick={onPrevious}
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </Button>
              <Button
                variant="secondary"
                aria-label="Next machine"
                className="px-2.5"
                disabled={!onNext}
                onClick={onNext}
              >
                <ChevronRight size={16} aria-hidden="true" />
              </Button>
              <ButtonLink variant="secondary" to={machineHref(entry.id)}>
                {/* "Page" on a phone, where the row of buttons has no room for more. */}
                <span className="max-sm:sr-only">Machine page</span>
                <span aria-hidden="true" className="sm:hidden">
                  Page
                </span>
                <ArrowUpRight size={16} aria-hidden="true" />
              </ButtonLink>
              <Button
                ref={closeRef}
                variant="ghost"
                aria-label="Close"
                className="px-2.5 max-sm:ml-auto"
                onClick={() => dialogRef.current?.close()}
              >
                <X size={18} aria-hidden="true" />
              </Button>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-4">
            <HeatBar
              done={overall.done}
              total={overall.total}
              label={`Progress of ${entry.machineName}`}
              className="h-3.5 flex-1"
            />
            <p
              className={clsx(
                'text-2xl font-semibold tracking-tight tabular-nums',
                overall.percent === null ? 'text-ink-400' : HEAT_TEXT[row.heat],
              )}
            >
              {overall.percent === null ? '—' : `${overall.percent}%`}
            </p>
          </div>
          <dl
            className={clsx(
              'mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-sm',
              assembly ? 'sm:grid-cols-4' : 'sm:grid-cols-3',
            )}
          >
            {assembly && (
              <Stat
                label="Assembly"
                value={row.assembly ? `${row.assembly.percent}%` : '—'}
                note={
                  row.assembly
                    ? `${row.assembly.signed} of ${row.assembly.steps} steps signed`
                    : 'no instructions'
                }
              />
            )}
            <Stat
              label="Quality checks"
              value={quality.total > 0 ? `${quality.finalised} / ${quality.total}` : '—'}
              note={quality.total > 0 ? stageNote(quality.started - quality.finalised) : 'none'}
            />
            <Stat label="Final inspection" {...finalStat(row.final)} />
            <Stat
              label="Deviations"
              value={`${deviations.open} open`}
              note={`${deviations.closed} closed`}
              tone={deviations.open > 0 ? 'nok' : undefined}
            />
          </dl>
        </header>

        <div
          // A machine of its own each time: its panels start at their top.
          key={entry.id}
          className="grid min-h-0 flex-1 grid-cols-1 content-start gap-5 overflow-y-auto overscroll-contain p-5 sm:p-6 lg:grid-cols-12"
        >
          {assembly && (
            <Panel
              title="Assembly instructions"
              count={entry.assemblies.length}
              className="lg:col-span-5"
            >
              <Instructions machineId={entry.id} assemblies={entry.assemblies} now={now} />
            </Panel>
          )}
          <Panel
            title="Quality checks and final inspection"
            className={assembly ? 'lg:col-span-4' : 'lg:col-span-7'}
          >
            <Checks quality={row.quality} final={row.final} spot={row.spot} />
          </Panel>
          <Panel
            title="Open deviations"
            count={deviations.open}
            className={assembly ? 'lg:col-span-3' : 'lg:col-span-5'}
          >
            <OpenDeviations row={row} now={now} />
          </Panel>
        </div>
      </div>
    </dialog>
  );
}

const stageNote = (inProgress: number) =>
  inProgress > 0 ? `finalised · ${inProgress} in progress` : 'finalised';

/** The final inspection in two words and a note: its state, and how many rows. */
function finalStat(final: readonly DashboardCheck[]): { value: string; note: string } {
  const [check] = final;
  if (!check) return { value: '—', note: 'none' };
  if (check.state === 'finalised') return { value: 'Finalised', note: `${check.total} rows` };
  if (check.state === 'not_started') return { value: 'Not started', note: `${check.total} rows` };
  return { value: 'In progress', note: `${check.filled} of ${check.total} rows filled` };
}

function Stat({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note: string;
  tone?: 'nok';
}) {
  return (
    <div>
      <dt className="text-xs font-medium text-ink-500">{label}</dt>
      <dd className={clsx('font-semibold', tone === 'nok' ? 'text-nok-fg' : 'text-ink-900')}>
        {value} <span className="text-xs font-normal text-ink-500">· {note}</span>
      </dd>
    </div>
  );
}

function Panel({
  title,
  count,
  className,
  children,
}: {
  title: string;
  count?: number;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={className}>
      <h3 id={id} className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-ink-900">
        {title}
        {count !== undefined && (
          <span className="text-xs font-medium text-ink-500 tabular-nums">{count}</span>
        )}
      </h3>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

const NOTHING = 'rounded-lg border border-dashed border-ink-300 px-4 py-3 text-sm text-ink-500';
/** A card's title that opens the page behind it: the link covers the card. */
const CARD_LINK =
  'font-medium text-ink-900 outline-none after:absolute after:inset-0 hover:underline';
const CARD_FOCUS = 'relative -outline-offset-2 outline-brand-600 has-[a:focus-visible]:outline-2';

// ---------------------------------------------------------------------------------------------
// Assembly instructions
// ---------------------------------------------------------------------------------------------

/**
 * Each instruction with its bar at once (the dashboard has those numbers); its tasks and who
 * signed last arrive with the machine's own list a moment later.
 */
function Instructions({
  machineId,
  assemblies,
  now,
}: {
  machineId: string;
  assemblies: readonly DashboardAssembly[];
  now: Date;
}) {
  const details = useMachineAssemblies(machineId);
  if (assemblies.length === 0) {
    return <p className={NOTHING}>No assembly instruction is bound to this machine.</p>;
  }
  const { tasks, tasksDone } = assemblyTotals(assemblies);
  return (
    <>
      {assemblies.length > 1 && (
        <p className="text-xs text-ink-500">
          {tasksDone} of {tasks} tasks done across {assemblies.length} instructions
        </p>
      )}
      {assemblies.map((instruction) => (
        <Instruction
          key={instruction.id}
          machineId={machineId}
          instruction={instruction}
          detail={details.data?.find((detail) => detail.id === instruction.id)}
          loading={details.isPending}
          now={now}
        />
      ))}
      {details.isError && (
        <p role="alert" className="text-xs text-nok-fg">
          The tasks could not be loaded: {errorMessage(details.error)}
        </p>
      )}
    </>
  );
}

function Instruction({
  machineId,
  instruction,
  detail,
  loading,
  now,
}: {
  machineId: string;
  instruction: DashboardAssembly;
  detail: MachineAssemblySummary | undefined;
  loading: boolean;
  now: Date;
}) {
  // The machine's own list is the fresher of the two once it is here.
  const { signed, steps, tasks, tasksDone, lastSignedAt } = detail ?? instruction;
  const percent = steps === 0 ? null : Math.floor((signed / steps) * 100);
  return (
    <div className="overflow-hidden rounded-lg border border-ink-200 bg-surface">
      <div className={clsx(CARD_FOCUS, 'px-4 pt-3.5 pb-3')}>
        <div className="flex items-baseline justify-between gap-3">
          <p className="min-w-0">
            <Link
              to={machineAssemblyHref(machineId, instruction.id)}
              className={clsx(CARD_LINK, 'wrap-anywhere')}
            >
              {instruction.name}
            </Link>{' '}
            <span className="text-xs whitespace-nowrap text-ink-500">
              Rev {instruction.templateRevision}
            </span>
          </p>
          <p className="text-sm font-semibold text-ink-900 tabular-nums">
            {percent === null ? '—' : `${percent}%`}
          </p>
        </div>
        <HeatBar
          done={signed}
          total={steps}
          label={`Steps signed of ${instruction.name}`}
          className="mt-2 h-2"
        />
        <p className="mt-1.5 text-xs text-ink-500">
          {tasksDone} of {tasks} tasks · {signed} of {steps} steps
          {lastSignedAt &&
            ` · signed last ${detail?.lastSignedInitials ? `by ${detail.lastSignedInitials} ` : ''}${agoText(lastSignedAt, now).toLowerCase()}`}
        </p>
      </div>
      {detail ? (
        <ol className="divide-y divide-ink-100 border-t border-ink-200 text-sm">
          {detail.taskProgress.map((task, index) => {
            const complete = task.steps > 0 && task.signed >= task.steps;
            return (
              // Titles may repeat: a task is its place in the instruction.
              <li key={index} className="flex items-center gap-3 px-4 py-2">
                <span className="w-5 shrink-0 text-xs text-ink-400 tabular-nums">{index + 1}</span>
                <span
                  className={clsx(
                    'min-w-0 flex-1 truncate',
                    complete ? 'text-ink-600' : 'text-ink-900',
                  )}
                  title={task.title}
                >
                  {task.title || 'Untitled task'}
                </span>
                <span
                  aria-hidden="true"
                  className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-ink-200 sm:w-24"
                >
                  <span
                    className={clsx(
                      'block h-full rounded-full',
                      complete ? 'bg-heat-high' : 'bg-brand-600',
                    )}
                    style={{ width: task.steps > 0 ? `${(task.signed / task.steps) * 100}%` : '0' }}
                  />
                </span>
                <span className="w-12 shrink-0 text-right text-xs text-ink-500 tabular-nums">
                  {task.signed}/{task.steps}
                  <span className="sr-only"> steps signed{complete && ', done'}</span>
                </span>
                <span className="w-4 shrink-0">
                  {complete && (
                    <Check size={14} strokeWidth={3} aria-hidden="true" className="text-ok-fg" />
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      ) : (
        loading && (
          <p className="border-t border-ink-200 px-4 py-2 text-xs text-ink-500">Loading tasks…</p>
        )
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Quality checks and the final inspection
// ---------------------------------------------------------------------------------------------

function Checks({
  quality,
  final,
  spot,
}: {
  quality: readonly DashboardCheck[];
  final: readonly DashboardCheck[];
  spot: readonly DashboardCheck[];
}) {
  return (
    <>
      {quality.length + final.length === 0 ? (
        <p className={NOTHING}>This machine has no checks yet.</p>
      ) : (
        <ol className="space-y-2.5">
          {quality.map((check, index) => (
            <CheckCard key={check.id} check={check} step={`QC ${index + 1}`} />
          ))}
          {quality.length > 0 && final.length > 0 && (
            <li aria-hidden="true" className="border-t border-dashed border-ink-300" />
          )}
          {final.map((check) => (
            <CheckCard key={check.id} check={check} step="Final" />
          ))}
        </ol>
      )}
      {spot.length > 0 && <SpotChecks checks={spot} />}
    </>
  );
}

/** Its spot checks under the checks of the build: number, day and state, and what is still open. */
function SpotChecks({ checks }: { checks: readonly DashboardCheck[] }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="mt-4">
      <h4 id={titleId} className="mb-1.5 text-xs font-medium text-ink-500">
        Spot checks
      </h4>
      <ul className="divide-y divide-ink-100 rounded-lg border border-ink-200 bg-surface">
        {checks.map((check) => (
          <li
            key={check.id}
            className={clsx(CARD_FOCUS, 'flex flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2')}
          >
            <Link to={inspectionHref(check.kind, check.id)} className={CARD_LINK}>
              {check.number}
            </Link>
            <span className="min-w-0 flex-1 text-xs text-ink-500">
              {check.date} · {check.state === 'finalised' ? 'Finalised' : 'In progress'}
            </span>
            {check.deviations.open > 0 && <Badge tone="nok">{check.deviations.open} open</Badge>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * A check: its mark, its place and name, its state and number, and its rows. One that is
 * started links to its page; one not started is started from the machine's page.
 */
function CheckCard({ check, step }: { check: DashboardCheck; step: string }) {
  const mark = checkMark(check);
  const title = check.kind === 'final' ? 'Final inspection' : checkTitle(check);
  const nok = check.nokCount > 0 ? `${check.nokCount} NOK` : 'no NOK';
  return (
    <li
      className={clsx(
        CARD_FOCUS,
        'flex items-start gap-3 rounded-lg border px-4 py-3',
        mark === 'progress' ? 'border-brand-300' : 'border-ink-200',
        mark === 'none' ? 'bg-transparent' : 'bg-surface',
      )}
    >
      <span className="mt-0.5">
        <CheckMarkDot mark={mark} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2">
          {check.kind === 'quality' && (
            <span className="text-xs font-medium text-ink-500">{step}</span>
          )}
          {mark === 'none' ? (
            <span className="font-medium text-ink-600">{title}</span>
          ) : (
            <Link to={inspectionHref(check.kind, check.id)} className={CARD_LINK}>
              {title}
            </Link>
          )}
        </p>
        <p className="text-xs text-ink-500">
          {mark === 'done' && `Finalised · ${check.number}`}
          {mark === 'progress' && `In progress · ${check.number}`}
          {mark === 'none' && 'Not started'}
        </p>
        <p className="mt-0.5 text-xs text-ink-500">
          {mark === 'done' && `${check.total} rows · ${nok}`}
          {mark === 'progress' && `${check.filled} of ${check.total} rows filled · ${nok}`}
          {mark === 'none' && `${check.total} rows`}
        </p>
        {mark === 'progress' && (
          <div aria-hidden="true" className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-200">
            <div
              className="h-full rounded-full bg-brand-600"
              style={{
                width:
                  check.total > 0 ? `${Math.min(100, (check.filled / check.total) * 100)}%` : '0',
              }}
            />
          </div>
        )}
      </div>
      {check.deviations.open > 0 && <Badge tone="nok">{check.deviations.open} open</Badge>}
    </li>
  );
}

// ---------------------------------------------------------------------------------------------
// Open deviations
// ---------------------------------------------------------------------------------------------

const KINDS: InspectionKind[] = ['quality', 'final', 'spot'];
const LOG_NAMES: Record<InspectionKind, string> = {
  quality: 'Quality check log',
  final: 'Final inspection log',
  spot: 'Spot check log',
};

/**
 * The machine's open deviations, oldest check first, each opening its inspection's Deviations
 * tab at it; under them, links to the logs with everything of this machine, closed too. The
 * count in the heading is the dashboard's own; the deviations come from the logs.
 */
function OpenDeviations({ row, now }: { row: DashboardRow; now: Date }) {
  const { entry } = row;
  const quality = useDeviationLog('quality');
  const final = useDeviationLog('final');
  const spot = useDeviationLog('spot');
  const logs = { quality, final, spot };
  const { open, closed } = entry.progress.deviations;
  /** The kinds the machine has deviations of: the logs worth a link. */
  const kinds = KINDS.filter((kind) =>
    entry.checks.some(
      (check) => check.kind === kind && check.deviations.open + check.deviations.closed > 0,
    ),
  );
  const shown = KINDS.flatMap((kind) =>
    (logs[kind].data?.entries ?? [])
      .filter((deviation) => deviation.machineRef === entry.id && deviation.status === 'open')
      .sort(compareLogEntries),
  );
  const pending = kinds.some((kind) => logs[kind].isPending);
  const failed = KINDS.map((kind) => logs[kind]).find((log) => log.isError);

  return (
    <>
      {open === 0 && shown.length === 0 ? (
        <p className={NOTHING}>No open deviations.</p>
      ) : pending && shown.length === 0 ? (
        <p className="text-xs text-ink-500">Loading deviations…</p>
      ) : (
        <ul className="space-y-2.5">
          {shown.map((deviation) => (
            <Deviation
              key={`${deviation.inspectionId}:${deviation.key}`}
              deviation={deviation}
              now={now}
            />
          ))}
        </ul>
      )}
      {failed && (
        <p role="alert" className="text-xs text-nok-fg">
          The deviations could not be loaded: {errorMessage(failed.error)}
        </p>
      )}
      {kinds.length > 0 && (
        <p className="text-xs text-ink-500">
          {closed} closed · All of {entry.machineName} in the{' '}
          {kinds.map((kind, index) => (
            <span key={kind}>
              {index > 0 && ' and the '}
              <Link
                to={`${LOG_PATHS[kind]}?${new URLSearchParams({ status: 'all', machine: entry.id })}`}
                className="font-medium text-brand-700 hover:underline"
              >
                {LOG_NAMES[kind]}
              </Link>
            </span>
          ))}
        </p>
      )}
    </>
  );
}

function Deviation({ deviation, now }: { deviation: DeviationLogEntry; now: Date }) {
  // A row's deviation is its checkpoint ("2.3 SMC filter cables"); one added beside the rows, or
  // a spot check's finding, is what was written as its description or title.
  const text = deviationDescription(deviation).trim() || 'No description';
  return (
    <li className={clsx(CARD_FOCUS, 'rounded-lg border border-nok-border bg-surface px-4 py-3')}>
      <p className="flex items-center justify-between gap-2 text-xs text-ink-500">
        <span className="tabular-nums">
          {deviation.inspectionNumber} · {deviation.deviationNumber}
        </span>
        <SeverityBadge severity={deviation.severity} className="h-5 px-2" />
      </p>
      <p className="mt-1 text-sm">
        <Link
          to={deviationsTabHref(deviation.kind, deviation.inspectionId, deviation.key)}
          className={clsx(CARD_LINK, 'line-clamp-3 wrap-anywhere')}
        >
          {text}
        </Link>
      </p>
      {deviation.comment && (
        <p className="mt-0.5 line-clamp-2 text-xs wrap-anywhere text-ink-600">
          {deviation.comment}
        </p>
      )}
      <p className="mt-0.5 text-xs text-ink-500">
        {deviation.resp || 'No responsible'} · {openText(daysSince(deviation.foundOn, now))}
      </p>
    </li>
  );
}
