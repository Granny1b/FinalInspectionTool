/**
 * The machines' dashboard: every machine with how far it has come, in one number and in its
 * parts. The number is the share of everything there is to do on the machine that is done: each
 * step of its assembly instructions that is signed and each row of its checks that is filled in
 * counts once. A new machine starts at 0 %; one with everything signed and every check finalised
 * is at 100 %. Deviations are no part of it: they are shown beside it. Nor are spot checks, which
 * have no rows: what they find is among the deviations.
 *
 * Pure, so the rules are tested without storage or a browser.
 */
import { z } from 'zod';
import { MachineAssemblySummarySchema } from './machineAssembly';
import { machineStage, MachineProgressSchema, MachineSchema } from './machines';
import { IdSchema, InspectionKindSchema, InspectionStateSchema } from './schemas';

const IsoDateTime = z.iso.datetime({ offset: true });
const Count = z.number().int().min(0);

/** One of a machine's checks on the dashboard: what it is, its state and how far it has come. */
export const DashboardCheckSchema = z.object({
  id: IdSchema,
  kind: InspectionKindSchema,
  templateId: IdSchema,
  /** The checklist's name as frozen in the check: "Quality check – Pre start up". */
  templateName: z.string(),
  /** "QC-2026-0004"; '' until it is started. */
  number: z.string(),
  state: InspectionStateSchema,
  filled: Count,
  total: Count,
  nokCount: Count,
  /** "YYYY-MM-DD" from its front page (the day it was started, unless changed). */
  date: z.string(),
  updatedAt: IsoDateTime,
  deviations: z.object({ open: Count, closed: Count }),
});
export type DashboardCheck = z.infer<typeof DashboardCheckSchema>;

/** One of a machine's assembly instructions on the dashboard: its size and what is signed. */
export const DashboardAssemblySchema = MachineAssemblySummarySchema.pick({
  id: true,
  templateId: true,
  templateRevision: true,
  name: true,
  tasks: true,
  tasksDone: true,
  steps: true,
  signed: true,
  minutes: true,
  minutesSigned: true,
  lastSignedAt: true,
});
export type DashboardAssembly = z.infer<typeof DashboardAssemblySchema>;

/** A machine on the dashboard. */
export const MachineDashboardEntrySchema = MachineSchema.extend({
  progress: MachineProgressSchema,
  /** In the order they are done: the quality checks in their model's order, then the final. */
  checks: z.array(DashboardCheckSchema),
  /** In the order they were bound to the machine. */
  assemblies: z.array(DashboardAssemblySchema),
});
export type MachineDashboardEntry = z.infer<typeof MachineDashboardEntrySchema>;

/** GET /api/machines?view=dashboard */
export const MachineDashboardSchema = z.array(MachineDashboardEntrySchema);
export type MachineDashboard = z.infer<typeof MachineDashboardSchema>;

/** What counts: the assembly instructions only where the installation uses them (Settings). */
export type DashboardOptions = { assembly: boolean };

type ProgressParts = Pick<MachineDashboardEntry, 'checks' | 'assemblies'>;

/** The rows of a check that are done: all of a finalised one, those filled in of one in progress. */
export function rowsDone(check: Pick<DashboardCheck, 'state' | 'filled' | 'total'>): number {
  if (check.state === 'finalised') return check.total;
  if (check.state === 'not_started') return 0;
  return Math.min(check.filled, check.total);
}

export type OverallProgress = {
  /** Steps signed and rows filled in. */
  done: number;
  /** Every step and every row the machine has. */
  total: number;
  /**
   * Whole percent, rounded down so that 100 means everything; at least 1 once something is done.
   * Null for a machine with nothing to do yet (no instruction, no check).
   */
  percent: number | null;
};

export function overallProgress(
  { checks, assemblies }: ProgressParts,
  { assembly }: DashboardOptions,
): OverallProgress {
  const instructions = assembly ? assemblies : [];
  const done =
    instructions.reduce((sum, instruction) => sum + instruction.signed, 0) +
    checks.reduce((sum, check) => sum + rowsDone(check), 0);
  const total =
    instructions.reduce((sum, instruction) => sum + instruction.steps, 0) +
    checks.reduce((sum, check) => sum + check.total, 0);
  return { done, total, percent: percentOf(done, total) };
}

/** Whole percent, rounded down; 1 at least once anything is done; null of nothing. */
export function percentOf(done: number, total: number): number | null {
  if (total <= 0) return null;
  if (done >= total) return 100;
  if (done <= 0) return 0;
  return Math.max(1, Math.floor((done / total) * 100));
}

/** The assembly instructions together: steps signed of all steps. */
export function assemblyTotals(assemblies: readonly DashboardAssembly[]): {
  signed: number;
  steps: number;
  tasksDone: number;
  tasks: number;
  percent: number | null;
} {
  const sum = (pick: (assembly: DashboardAssembly) => number) =>
    assemblies.reduce((total, assembly) => total + pick(assembly), 0);
  const signed = sum((assembly) => assembly.signed);
  const steps = sum((assembly) => assembly.steps);
  return {
    signed,
    steps,
    tasksDone: sum((assembly) => assembly.tasksDone),
    tasks: sum((assembly) => assembly.tasks),
    percent: percentOf(signed, steps),
  };
}

/**
 * The colour of a progress bar: red while less than a third is done, amber up to two thirds,
 * green beyond. It says how far, not how late: a machine just started is red.
 */
export const PROGRESS_HEATS = ['low', 'mid', 'high'] as const;
export type ProgressHeat = (typeof PROGRESS_HEATS)[number];

export function progressHeat(done: number, total: number): ProgressHeat {
  if (total <= 0 || done * 3 < total) return 'low';
  return done * 3 < total * 2 ? 'mid' : 'high';
}

/**
 * When someone last worked on the machine: the latest step signed, or the latest change of a
 * check that is started. Null when nothing has been signed or started.
 */
export function lastActivityAt(
  { checks, assemblies }: ProgressParts,
  { assembly }: DashboardOptions,
): string | null {
  const moments = [
    ...(assembly ? assemblies.flatMap((instruction) => instruction.lastSignedAt ?? []) : []),
    ...checks.filter((check) => check.state !== 'not_started').map((check) => check.updatedAt),
  ];
  // Compared as moments: the stored strings may carry different offsets.
  return moments.reduce<string | null>(
    (latest, moment) =>
      latest === null || Date.parse(moment) > Date.parse(latest) ? moment : latest,
    null,
  );
}

/** After this many days without anything signed or filled in, a machine in work is quiet. */
export const QUIET_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * A machine with work left that nobody has touched for a week (since it was made, when nothing
 * was done on it yet). One that is done is never quiet, nor one with nothing to do yet.
 */
export function isQuiet(
  entry: Pick<MachineDashboardEntry, 'progress' | 'createdAt'> & ProgressParts,
  now: Date,
  options: DashboardOptions,
): boolean {
  if (isComplete(entry, options) || overallProgress(entry, options).total === 0) return false;
  const since = lastActivityAt(entry, options) ?? entry.createdAt;
  return now.getTime() - Date.parse(since) >= QUIET_DAYS * DAY_MS;
}

/**
 * Nothing left to do on it: every step signed, every check finalised and no deviation open. A
 * machine without checks (a model with assembly instructions only) is complete when every step
 * is signed; one with nothing at all is not.
 */
export function isComplete(
  entry: Pick<MachineDashboardEntry, 'progress'> & ProgressParts,
  options: DashboardOptions,
): boolean {
  const stage = machineStage(entry.progress);
  if (stage !== 'done' && stage !== 'no_checks') return false;
  // What a spot check found on a machine without checks is still to be dealt with.
  if (entry.progress.deviations.open > 0) return false;
  const { done, total } = overallProgress(entry, options);
  return total > 0 && done >= total;
}

/** The dashboard's headline numbers, over the machines given (those the filters show). */
export type DashboardTotals = {
  machines: number;
  /** With work left; the others are complete. */
  inWork: number;
  assembly: { signed: number; steps: number; percent: number | null };
  quality: { total: number; finalised: number; inProgress: number };
  final: {
    total: number;
    finalised: number;
    inProgress: number;
    /** Machines whose quality checks are all finalised and whose final inspection waits. */
    ready: number;
  };
  deviations: { open: number; machines: number };
};

export function dashboardTotals(
  entries: readonly MachineDashboardEntry[],
  options: DashboardOptions,
): DashboardTotals {
  const totals: DashboardTotals = {
    machines: entries.length,
    inWork: 0,
    assembly: { signed: 0, steps: 0, percent: null },
    quality: { total: 0, finalised: 0, inProgress: 0 },
    final: { total: 0, finalised: 0, inProgress: 0, ready: 0 },
    deviations: { open: 0, machines: 0 },
  };
  for (const entry of entries) {
    if (!isComplete(entry, options)) totals.inWork += 1;
    if (options.assembly) {
      const { signed, steps } = assemblyTotals(entry.assemblies);
      totals.assembly.signed += signed;
      totals.assembly.steps += steps;
    }
    const { quality, final, deviations } = entry.progress;
    totals.quality.total += quality.total;
    totals.quality.finalised += quality.finalised;
    totals.quality.inProgress += quality.started - quality.finalised;
    totals.final.total += final.total;
    totals.final.finalised += final.finalised;
    totals.final.inProgress += final.started - final.finalised;
    if (machineStage(entry.progress) === 'ready') totals.final.ready += 1;
    totals.deviations.open += deviations.open;
    if (deviations.open > 0) totals.deviations.machines += 1;
  }
  totals.assembly.percent = percentOf(totals.assembly.signed, totals.assembly.steps);
  return totals;
}
