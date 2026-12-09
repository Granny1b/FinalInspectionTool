/**
 * What the machines' dashboard shows, worked out without a browser: its filters and its order
 * (kept in the address, with the machine that is opened), each machine's row, and the words for
 * when it was last worked on.
 */
import {
  assemblyTotals,
  isComplete,
  isQuiet,
  lastActivityAt,
  machineStage,
  overallProgress,
  progressHeat,
  swedishDay,
  type DashboardCheck,
  type DashboardOptions,
  type MachineDashboardEntry,
  type MachineModel,
  type OverallProgress,
  type ProgressHeat,
} from '@modig/shared';
import {
  filterFromParams,
  filterToParams,
  matchingMachines,
  type MachineFilter,
} from '../machines/model';

export const DASHBOARD_PATH = '/machines/dashboard';

// ---------------------------------------------------------------------------------------------
// Filters, order and the opened machine (?q=&model=&stage=&sort=&machine=)
// ---------------------------------------------------------------------------------------------

export const DASHBOARD_SORTS = ['least', 'most', 'name', 'quiet'] as const;
export type DashboardSort = (typeof DASHBOARD_SORTS)[number];

export const DASHBOARD_SORT_LABELS: Record<DashboardSort, string> = {
  least: 'Least done first',
  most: 'Most done first',
  name: 'Machine ID',
  quiet: 'Quiet the longest',
};

/** The machines with the most left to do come first, unless another order is picked. */
export const DEFAULT_SORT: DashboardSort = 'least';

export type DashboardFilter = MachineFilter & { sort: DashboardSort };

export function dashboardFilterFromParams(params: URLSearchParams): DashboardFilter {
  const sort = params.get('sort') ?? '';
  return {
    ...filterFromParams(params),
    sort: (DASHBOARD_SORTS as readonly string[]).includes(sort)
      ? (sort as DashboardSort)
      : DEFAULT_SORT,
  };
}

/** The machine that is opened, from the address; null when none is. */
export function openedFromParams(params: URLSearchParams): string | null {
  return params.get('machine') || null;
}

/** Only what is in use, so the dashboard as it opens has a clean address. */
export function dashboardParams(filter: DashboardFilter, opened: string | null): URLSearchParams {
  const params = filterToParams(filter);
  if (filter.sort !== DEFAULT_SORT) params.set('sort', filter.sort);
  if (opened) params.set('machine', opened);
  return params;
}

/**
 * What a link that opens a machine leaves in the page's history: the machine was opened from
 * the list (not from a link sent to someone), so closing it goes back to the list and Back does
 * not open it again.
 */
export const OPENED_STATE = { openedHere: true };

export function wasOpenedHere(state: unknown): boolean {
  return typeof state === 'object' && state !== null && 'openedHere' in state;
}

// ---------------------------------------------------------------------------------------------
// A machine's row
// ---------------------------------------------------------------------------------------------

/** A check at a glance: finalised, in progress, not started. */
export type CheckMark = 'done' | 'progress' | 'none';

export function checkMark(check: Pick<DashboardCheck, 'state'>): CheckMark {
  if (check.state === 'finalised') return 'done';
  return check.state === 'in_progress' ? 'progress' : 'none';
}

export type DashboardRow = {
  entry: MachineDashboardEntry;
  overall: OverallProgress;
  heat: ProgressHeat;
  /** Steps signed of all its assembly instructions; null where they are not used or it has none. */
  assembly: { signed: number; steps: number; percent: number } | null;
  quality: DashboardCheck[];
  final: DashboardCheck[];
  /** Its spot checks, the newest first: no step of the build, so no part of the bar. */
  spot: DashboardCheck[];
  /** The latest step signed or change of a started check; null when nothing was done yet. */
  lastActivity: string | null;
  /** Work left, and nobody has touched it for a week. */
  quiet: boolean;
  complete: boolean;
};

export function dashboardRow(
  entry: MachineDashboardEntry,
  options: DashboardOptions,
  now: Date,
): DashboardRow {
  const overall = overallProgress(entry, options);
  const { signed, steps, percent } = assemblyTotals(entry.assemblies);
  return {
    entry,
    overall,
    heat: progressHeat(overall.done, overall.total),
    assembly: options.assembly && percent !== null ? { signed, steps, percent } : null,
    quality: entry.checks.filter((check) => check.kind === 'quality'),
    final: entry.checks.filter((check) => check.kind === 'final'),
    spot: entry.checks.filter((check) => check.kind === 'spot'),
    lastActivity: lastActivityAt(entry, options),
    quiet: isQuiet(entry, now, options),
    complete: isComplete(entry, options),
  };
}

/**
 * The machines that match the filters, as rows in the order picked. `entries` come by Machine
 * ID, which settles every tie.
 */
export function dashboardRows(
  entries: readonly MachineDashboardEntry[],
  filter: DashboardFilter,
  models: readonly MachineModel[] | undefined,
  options: DashboardOptions,
  now: Date,
): DashboardRow[] {
  const rows = matchingMachines(entries, filter.query, models)
    .filter(
      (entry) =>
        (!filter.model || entry.modelCode === filter.model) &&
        (!filter.stage || machineStage(entry.progress) === filter.stage),
    )
    .map((entry) => dashboardRow(entry, options, now));
  const compare = COMPARE[filter.sort];
  // Array.prototype.sort is stable: equal rows stay by Machine ID.
  return compare ? rows.sort(compare) : rows;
}

/** How much is done, 0 to 1; null for a machine with nothing to do yet (it sorts last). */
const share = ({ overall }: DashboardRow) =>
  overall.total > 0 ? overall.done / overall.total : null;

function byShare(direction: 1 | -1) {
  return (a: DashboardRow, b: DashboardRow) => {
    const [left, right] = [share(a), share(b)];
    if (left === null || right === null) return Number(left === null) - Number(right === null);
    return (left - right) * direction;
  };
}

/** Since when nobody has worked on it: its last activity, else when it was made. */
const since = (row: DashboardRow) => Date.parse(row.lastActivity ?? row.entry.createdAt);

const COMPARE: Record<DashboardSort, ((a: DashboardRow, b: DashboardRow) => number) | null> = {
  least: byShare(1),
  most: byShare(-1),
  name: null,
  // Those with nothing left to do are not waiting for anyone: last.
  quiet: (a, b) => Number(a.complete) - Number(b.complete) || since(a) - since(b),
};

// ---------------------------------------------------------------------------------------------
// When
// ---------------------------------------------------------------------------------------------

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole calendar days in Sweden from `iso` to `now`: 0 today, 1 yesterday. */
export function daysSince(iso: string, now: Date): number {
  const day = (moment: Date | string) => Date.parse(`${swedishDay(moment)}T00:00:00Z`);
  return Math.max(0, Math.round((day(now) - day(iso)) / DAY_MS));
}

/** "Today", "Yesterday", "3 d ago", "2 wk ago", "4 mo ago": how long ago, by the calendar. */
export function agoText(iso: string, now: Date): string {
  const days = daysSince(iso, now);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 14) return `${days} d ago`;
  if (days < 70) return `${Math.floor(days / 7)} wk ago`;
  return `${Math.floor(days / 30)} mo ago`;
}

/** "found today", "open 1 day", "open 12 days": how long a deviation has been open. */
export function openText(days: number): string {
  if (days === 0) return 'found today';
  return days === 1 ? 'open 1 day' : `open ${days} days`;
}
