import { describe, expect, it } from 'vitest';
import {
  assemblyTotals,
  dashboardTotals,
  isComplete,
  isQuiet,
  lastActivityAt,
  overallProgress,
  percentOf,
  progressHeat,
  rowsDone,
  type DashboardAssembly,
  type DashboardCheck,
  type MachineDashboardEntry,
} from './machineDashboard';
import { machineProgress } from './machines';

const WITH = { assembly: true };
const WITHOUT = { assembly: false };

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
    updatedAt: '2026-12-01T08:00:00.000Z',
    deviations: { open: 0, closed: 0 },
    ...overrides,
  };
}

function instruction(overrides: Partial<DashboardAssembly> = {}): DashboardAssembly {
  return {
    id: 'a1',
    templateId: 'ta',
    templateRevision: 1,
    name: 'RMMG build',
    tasks: 4,
    tasksDone: 1,
    steps: 40,
    signed: 10,
    minutes: 400,
    minutesSigned: 100,
    ...overrides,
  };
}

/** A machine whose headline counts follow from its checks, as the API makes them. */
function machine(
  checks: DashboardCheck[],
  assemblies: DashboardAssembly[] = [],
  overrides: Partial<MachineDashboardEntry> = {},
): MachineDashboardEntry {
  const deviations = checks.reduce(
    (sum, own) => ({
      open: sum.open + own.deviations.open,
      closed: sum.closed + own.deviations.closed,
    }),
    { open: 0, closed: 0 },
  );
  return {
    id: 'm1',
    machineName: 'Magellan#1',
    modelCode: 'RMMG',
    serialNumber: '1001',
    createdAt: '2026-11-01T08:00:00.000Z',
    createdBy: 'sam@modig.se',
    updatedAt: '2026-11-01T08:00:00.000Z',
    updatedBy: 'sam@modig.se',
    progress: machineProgress(checks, deviations),
    checks,
    assemblies,
    ...overrides,
  };
}

const finalised = (overrides: Partial<DashboardCheck> = {}) =>
  check({ state: 'finalised', filled: 10, ...overrides });
const final = (overrides: Partial<DashboardCheck> = {}) =>
  check({ id: 'f1', kind: 'final', templateName: 'Final inspection', ...overrides });

describe('the overall progress', () => {
  it('counts every signed step and every filled row once', () => {
    const entry = machine(
      [check(), check({ id: 'c2', state: 'not_started', filled: 0, total: 20 })],
      [instruction(), instruction({ id: 'a2', steps: 30, signed: 30 })],
    );
    // 10 + 30 steps signed and 5 rows filled, of 70 steps and 30 rows.
    expect(overallProgress(entry, WITH)).toEqual({ done: 45, total: 100, percent: 45 });
  });

  it('leaves the assembly instructions out where they are not used', () => {
    const entry = machine([check()], [instruction()]);
    expect(overallProgress(entry, WITHOUT)).toEqual({ done: 5, total: 10, percent: 50 });
  });

  it('takes a finalised check as done whatever was left blank, and one not started as nothing', () => {
    expect(rowsDone(check({ state: 'finalised', filled: 8, total: 10 }))).toBe(10);
    // A copy that was filled in and then lost rows to a checklist change.
    expect(rowsDone(check({ filled: 12, total: 10 }))).toBe(10);
    expect(rowsDone(check({ state: 'not_started', filled: 3 }))).toBe(0);
  });

  it('is nothing for a machine with nothing to do yet', () => {
    expect(overallProgress(machine([]), WITH)).toEqual({ done: 0, total: 0, percent: null });
  });

  it('says 100 only when everything is done, and 0 only when nothing is', () => {
    expect(percentOf(999, 1000)).toBe(99);
    expect(percentOf(1000, 1000)).toBe(100);
    expect(percentOf(1, 1000)).toBe(1);
    expect(percentOf(0, 1000)).toBe(0);
    expect(percentOf(0, 0)).toBeNull();
  });

  it('adds up the assembly instructions', () => {
    expect(assemblyTotals([instruction(), instruction({ id: 'a2', tasksDone: 4 })])).toEqual({
      signed: 20,
      steps: 80,
      tasksDone: 5,
      tasks: 8,
      percent: 25,
    });
    expect(assemblyTotals([]).percent).toBeNull();
  });
});

describe('the colour of a progress bar', () => {
  it('is red under a third, amber up to two thirds, green from there', () => {
    expect(progressHeat(0, 90)).toBe('low');
    expect(progressHeat(29, 90)).toBe('low');
    expect(progressHeat(30, 90)).toBe('mid');
    expect(progressHeat(59, 90)).toBe('mid');
    expect(progressHeat(60, 90)).toBe('high');
    expect(progressHeat(90, 90)).toBe('high');
    expect(progressHeat(0, 0)).toBe('low');
  });
});

describe('the last activity', () => {
  it('is the latest step signed or change of a started check', () => {
    const entry = machine(
      [
        check({ updatedAt: '2026-12-03T08:00:00.000Z' }),
        // Not started: made with the machine, nobody worked on it.
        check({ id: 'c2', state: 'not_started', updatedAt: '2026-12-08T08:00:00.000Z' }),
      ],
      [
        instruction({ lastSignedAt: '2026-12-05T09:00:00.000+01:00' }),
        instruction({ id: 'a2', signed: 0 }),
      ],
    );
    expect(lastActivityAt(entry, WITH)).toBe('2026-12-05T09:00:00.000+01:00');
    expect(lastActivityAt(entry, WITHOUT)).toBe('2026-12-03T08:00:00.000Z');
    expect(lastActivityAt(machine([check({ state: 'not_started' })]), WITH)).toBeNull();
  });

  it('makes a machine quiet after a week without any, counted from when it was made', () => {
    const entry = machine([check({ updatedAt: '2026-12-01T08:00:00.000Z' })]);
    expect(isQuiet(entry, new Date('2026-12-08T07:59:00.000Z'), WITH)).toBe(false);
    expect(isQuiet(entry, new Date('2026-12-08T08:00:00.000Z'), WITH)).toBe(true);

    const untouched = machine([check({ state: 'not_started', filled: 0 })]);
    expect(isQuiet(untouched, new Date('2026-11-07T08:00:00.000Z'), WITH)).toBe(false);
    expect(isQuiet(untouched, new Date('2026-11-09T08:00:00.000Z'), WITH)).toBe(true);
  });

  it('never calls a finished or an empty machine quiet', () => {
    const later = new Date('2027-06-01T08:00:00.000Z');
    expect(isQuiet(machine([finalised(), final({ state: 'finalised' })]), later, WITH)).toBe(false);
    expect(isQuiet(machine([]), later, WITH)).toBe(false);
  });
});

describe('a complete machine', () => {
  const done = [finalised(), final({ state: 'finalised' })];

  it('has every check finalised, no deviation open and every step signed', () => {
    expect(isComplete(machine(done), WITH)).toBe(true);
    expect(isComplete(machine(done, [instruction()]), WITH)).toBe(false);
    expect(isComplete(machine(done, [instruction()]), WITHOUT)).toBe(true);
    expect(isComplete(machine(done, [instruction({ signed: 40 })]), WITH)).toBe(true);
    const open = [finalised({ deviations: { open: 1, closed: 0 } }), final({ state: 'finalised' })];
    expect(isComplete(machine(open), WITH)).toBe(false);
  });

  it('is not held back by a spot check, only by what one found and is still open', () => {
    const spot = (overrides: Partial<DashboardCheck> = {}) =>
      check({ id: 's1', kind: 'spot', number: 'SC-2026-0001', filled: 0, total: 0, ...overrides });
    // In progress or finalised, a spot check is no step of the build: the bar is the checks'.
    expect(overallProgress(machine([...done, spot()]), WITH)).toEqual(
      overallProgress(machine(done), WITH),
    );
    expect(isComplete(machine([...done, spot()]), WITH)).toBe(true);
    expect(isComplete(machine([...done, spot({ deviations: { open: 1, closed: 2 } })]), WITH)).toBe(
      false,
    );
    expect(isComplete(machine([...done, spot({ deviations: { open: 0, closed: 3 } })]), WITH)).toBe(
      true,
    );
    // A machine with assembly only: what a spot check found there is still to be dealt with.
    const signed = [instruction({ signed: 40 })];
    expect(isComplete(machine([spot()], signed), WITH)).toBe(true);
    expect(isComplete(machine([spot({ deviations: { open: 1, closed: 0 } })], signed), WITH)).toBe(
      false,
    );
  });

  it('may have assembly instructions only, but not nothing', () => {
    expect(isComplete(machine([], [instruction({ signed: 40 })]), WITH)).toBe(true);
    expect(isComplete(machine([], [instruction()]), WITH)).toBe(false);
    expect(isComplete(machine([]), WITH)).toBe(false);
  });
});

describe('the headline numbers', () => {
  const entries = [
    // In build: one quality check in progress with an open deviation, assembly a quarter in.
    machine(
      [check({ deviations: { open: 2, closed: 1 } }), final({ state: 'not_started', filled: 0 })],
      [instruction()],
    ),
    // Ready for its final inspection.
    machine([finalised(), final({ state: 'not_started', filled: 0 })], [], { id: 'm2' }),
    // Done.
    machine([finalised(), final({ state: 'finalised' })], [instruction({ signed: 40 })], {
      id: 'm3',
    }),
  ];

  it('counts machines in work, checks by state and open deviations', () => {
    expect(dashboardTotals(entries, WITH)).toEqual({
      machines: 3,
      inWork: 2,
      assembly: { signed: 50, steps: 80, percent: 62 },
      quality: { total: 3, finalised: 2, inProgress: 1 },
      final: { total: 3, finalised: 1, inProgress: 0, ready: 1 },
      deviations: { open: 2, machines: 1 },
    });
  });

  it('has no assembly numbers where the instructions are not used', () => {
    expect(dashboardTotals(entries, WITHOUT).assembly).toEqual({
      signed: 0,
      steps: 0,
      percent: null,
    });
    expect(dashboardTotals([], WITH)).toMatchObject({ machines: 0, inWork: 0 });
  });
});
