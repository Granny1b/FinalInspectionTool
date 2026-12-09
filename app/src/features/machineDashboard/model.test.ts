import {
  machineProgress,
  type DashboardAssembly,
  type DashboardCheck,
  type MachineDashboardEntry,
} from '@modig/shared';
import { describe, expect, it } from 'vitest';
import {
  agoText,
  checkMark,
  dashboardFilterFromParams,
  dashboardParams,
  dashboardRow,
  dashboardRows,
  daysSince,
  openedFromParams,
  openText,
  wasOpenedHere,
  type DashboardFilter,
} from './model';

const NOW = new Date('2026-12-09T10:00:00.000Z');
const WITH = { assembly: true };
const MODELS = [{ code: 'RMMG', name: 'RigiMill MG' }];
const ALL: DashboardFilter = { query: '', model: '', stage: '', sort: 'least' };

function check(overrides: Partial<DashboardCheck> = {}): DashboardCheck {
  return {
    id: 'c1',
    kind: 'quality',
    templateId: 't1',
    templateName: 'Quality check – Pre start up',
    number: 'QC-2026-0001',
    state: 'in_progress',
    filled: 5,
    total: 10,
    nokCount: 0,
    date: '2026-12-01',
    updatedAt: '2026-12-08T08:00:00.000Z',
    deviations: { open: 0, closed: 0 },
    ...overrides,
  };
}

function instruction(signed: number, lastSignedAt?: string): DashboardAssembly {
  return {
    id: 'a1',
    templateId: 'ta',
    templateRevision: 1,
    name: 'RMMG build',
    tasks: 4,
    tasksDone: 0,
    steps: 40,
    signed,
    minutes: 400,
    minutesSigned: 0,
    ...(lastSignedAt && { lastSignedAt }),
  };
}

function machine(
  name: string,
  checks: DashboardCheck[],
  assemblies: DashboardAssembly[] = [],
  overrides: Partial<MachineDashboardEntry> = {},
): MachineDashboardEntry {
  return {
    id: name.replace(/\W/g, ''),
    machineName: name,
    modelCode: 'RMMG',
    serialNumber: '1001',
    createdAt: '2026-11-01T08:00:00.000Z',
    createdBy: 'sam@modig.se',
    updatedAt: '2026-11-01T08:00:00.000Z',
    updatedBy: 'sam@modig.se',
    progress: machineProgress(checks, { open: 0, closed: 0 }),
    checks,
    assemblies,
    ...overrides,
  };
}

const finalised = (overrides: Partial<DashboardCheck> = {}) =>
  check({ state: 'finalised', filled: 10, ...overrides });
const final = (overrides: Partial<DashboardCheck> = {}) =>
  check({ id: 'f1', kind: 'final', templateName: 'Final inspection', ...overrides });

// By Machine ID, as the API gives them.
const fresh = machine('Atlas#1', [check({ state: 'not_started', filled: 0 })], [instruction(0)]);
const done = machine('Magellan#1', [finalised(), final({ state: 'finalised', filled: 10 })]);
const half = machine('Magellan#2', [check()], [instruction(20, '2026-12-09T08:00:00.000Z')]);
const empty = machine('Orion#1', []);
const stale = machine('Vega#1', [check({ updatedAt: '2026-11-20T08:00:00.000Z' })]);
const ENTRIES = [fresh, done, half, empty, stale];

const names = (filter: Partial<DashboardFilter>) =>
  dashboardRows(ENTRIES, { ...ALL, ...filter }, MODELS, WITH, NOW).map(
    (row) => row.entry.machineName,
  );

describe('the address', () => {
  it('holds the filters, the order and the opened machine, and only those in use', () => {
    const params = new URLSearchParams(
      'q=magellan&model=RMMG&stage=in_build&sort=quiet&machine=m1',
    );
    const filter = dashboardFilterFromParams(params);
    expect(filter).toEqual({ query: 'magellan', model: 'RMMG', stage: 'in_build', sort: 'quiet' });
    expect(openedFromParams(params)).toBe('m1');
    expect(dashboardParams(filter, 'm1').toString()).toBe(params.toString());
    expect(dashboardParams(ALL, null).toString()).toBe('');
    expect(openedFromParams(new URLSearchParams())).toBeNull();
  });

  it('falls back to least done first for an order it does not know', () => {
    expect(dashboardFilterFromParams(new URLSearchParams('sort=newest')).sort).toBe('least');
  });

  it('knows a machine opened from the list from one opened by a link', () => {
    expect(wasOpenedHere({ openedHere: true })).toBe(true);
    expect(wasOpenedHere(null)).toBe(false);
    expect(wasOpenedHere(undefined)).toBe(false);
  });
});

describe('a row', () => {
  it('has the progress and its heat, the assembly, the checks by kind and the last activity', () => {
    const row = dashboardRow(half, WITH, NOW);
    // 20 steps and 5 rows of 40 and 10.
    expect(row.overall).toEqual({ done: 25, total: 50, percent: 50 });
    expect(row.heat).toBe('mid');
    expect(row.assembly).toEqual({ signed: 20, steps: 40, percent: 50 });
    expect(row.quality).toHaveLength(1);
    expect(row.final).toHaveLength(0);
    expect(row.lastActivity).toBe('2026-12-09T08:00:00.000Z');
    expect(row).toMatchObject({ quiet: false, complete: false });
  });

  it('leaves the assembly out where the instructions are not used, or the machine has none', () => {
    const without = dashboardRow(half, { assembly: false }, NOW);
    expect(without.assembly).toBeNull();
    expect(without.overall).toEqual({ done: 5, total: 10, percent: 50 });
    expect(dashboardRow(stale, WITH, NOW).assembly).toBeNull();
  });

  it('is quiet after a week without work, and complete when nothing is left', () => {
    expect(dashboardRow(stale, WITH, NOW).quiet).toBe(true);
    expect(dashboardRow(done, WITH, NOW)).toMatchObject({ quiet: false, complete: true });
  });

  it('marks a check by its state', () => {
    expect(checkMark({ state: 'finalised' })).toBe('done');
    expect(checkMark({ state: 'in_progress' })).toBe('progress');
    expect(checkMark({ state: 'not_started' })).toBe('none');
  });
});

describe('the rows shown', () => {
  it('come least done first, a machine with nothing to do last', () => {
    expect(names({})).toEqual(['Atlas#1', 'Magellan#2', 'Vega#1', 'Magellan#1', 'Orion#1']);
  });

  it('come most done first, by Machine ID, or quiet the longest', () => {
    expect(names({ sort: 'most' })).toEqual([
      'Magellan#1',
      'Magellan#2',
      'Vega#1',
      'Atlas#1',
      'Orion#1',
    ]);
    expect(names({ sort: 'name' })).toEqual(ENTRIES.map((entry) => entry.machineName));
    // Since it was made for those nothing was done on; the finished one is not waiting.
    expect(names({ sort: 'quiet' })).toEqual([
      'Atlas#1',
      'Orion#1',
      'Vega#1',
      'Magellan#2',
      'Magellan#1',
    ]);
  });

  it('are searched and filtered as the machines list is', () => {
    expect(names({ query: 'magellan' })).toEqual(['Magellan#2', 'Magellan#1']);
    expect(names({ stage: 'done' })).toEqual(['Magellan#1']);
    expect(names({ stage: 'no_checks' })).toEqual(['Orion#1']);
    expect(names({ model: 'IM' })).toEqual([]);
    expect(names({ query: 'rigimill vega' })).toEqual(['Vega#1']);
  });
});

describe('when', () => {
  it('counts calendar days in Sweden', () => {
    // 23:30 in Stockholm the day before, half an hour before midnight.
    expect(daysSince('2026-12-08T22:30:00.000Z', NOW)).toBe(1);
    expect(daysSince('2026-12-08T23:30:00.000Z', NOW)).toBe(0);
    expect(daysSince('2026-12-10T08:00:00.000Z', NOW)).toBe(0);
  });

  it('says how long ago in words', () => {
    const ago = (days: number) =>
      agoText(new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000).toISOString(), NOW);
    expect(ago(0)).toBe('Today');
    expect(ago(1)).toBe('Yesterday');
    expect(ago(3)).toBe('3 d ago');
    expect(ago(13)).toBe('13 d ago');
    expect(ago(14)).toBe('2 wk ago');
    expect(ago(69)).toBe('9 wk ago');
    expect(ago(70)).toBe('2 mo ago');
    expect(ago(200)).toBe('6 mo ago');
  });

  it('says how long a deviation has been open', () => {
    expect(openText(0)).toBe('found today');
    expect(openText(1)).toBe('open 1 day');
    expect(openText(12)).toBe('open 12 days');
  });
});
