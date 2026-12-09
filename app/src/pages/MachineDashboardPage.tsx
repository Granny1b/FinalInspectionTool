import {
  dashboardTotals,
  MACHINE_STAGE_LABELS,
  MACHINE_STAGES,
  type MachineModel,
} from '@modig/shared';
import clsx from 'clsx';
import { Factory, Hourglass, Plus, Search, SearchX } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { Button, ButtonLink } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { INPUT } from '../components/Field';
import { PageHeader } from '../components/PageHeader';
import { LoadError, PageLoading } from '../components/PageStates';
import { DashboardList } from '../features/machineDashboard/DashboardList';
import { DashboardTiles } from '../features/machineDashboard/DashboardTiles';
import { HEAT_BAR, HEAT_WORDS } from '../features/machineDashboard/heat';
import {
  DASHBOARD_SORT_LABELS,
  DASHBOARD_SORTS,
  dashboardFilterFromParams,
  dashboardParams,
  dashboardRows,
  openedFromParams,
  wasOpenedHere,
  type DashboardFilter,
  type DashboardSort,
} from '../features/machineDashboard/model';
import { OpenedMachine } from '../features/machineDashboard/OpenedMachine';
import { useMachineDashboard } from '../features/machineDashboard/queries';
import { MachinesTabs } from '../features/machines/MachinesTabs';
import { isFiltered } from '../features/machines/model';
import { errorMessage } from '../lib/api';
import { modelName, useSettings } from '../lib/useSettings';

const BY_NAME = new Intl.Collator('sv', { sensitivity: 'base', numeric: true });
const HEATS = ['low', 'mid', 'high'] as const;

/**
 * `/machines/dashboard`: how far every machine has come. A row per machine with its progress as
 * one bar (every assembly step signed and every checklist row filled in, of everything the
 * machine has), red while under a third is done, amber up to two thirds and green beyond; with
 * it the assembly signed, a mark per check, the open deviations and when it was last worked on.
 * A row opens the machine over nearly the whole window (`?machine=`), with all of it in detail.
 * Searched, filtered and ordered as the address says; brought up to date every minute.
 */
export function MachineDashboardPage() {
  const dashboard = useMachineDashboard();
  const settings = useSettings();
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const filter = dashboardFilterFromParams(params);
  const opened = openedFromParams(params);
  const models = settings.data?.machineModels;
  // Where the installation does not use assembly instructions, they are no part of the progress.
  const assembly = settings.data?.showAssembly === true;
  // The moment "today" and "a week ago" are counted from: when the data last arrived.
  const [now, setNow] = useState(() => new Date());
  const [seen, setSeen] = useState(dashboard.dataUpdatedAt);
  if (seen !== dashboard.dataUpdatedAt) {
    setSeen(dashboard.dataUpdatedAt);
    setNow(new Date());
  }

  const all = dashboard.data;
  const rows = useMemo(
    () => (all ? dashboardRows(all, filter, models, { assembly }, now) : []),
    // The filter is read from the address anew at every render: compared by what it holds.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [all, filter.query, filter.model, filter.stage, filter.sort, models, assembly, now],
  );
  const totals = useMemo(
    () =>
      dashboardTotals(
        rows.map((row) => row.entry),
        { assembly },
      ),
    [rows, assembly],
  );
  const modelOptions = useMemo(() => modelsIn(all ?? [], models), [all, models]);

  const setFilter = (next: DashboardFilter) =>
    setParams(dashboardParams(next, null), { replace: true, flushSync: true });
  const openHref = (machineId: string) => `?${dashboardParams(filter, machineId)}`;
  const openedIndex = opened ? rows.findIndex((row) => row.entry.id === opened) : -1;
  const openedRow = rows[openedIndex];
  /** To the machine before or after: in place of the one that is open, not on top of it. */
  const step = (by: 1 | -1) => {
    const target = rows[openedIndex + by];
    if (!target) return undefined;
    return () => void navigate(openHref(target.entry.id), { replace: true, state: location.state });
  };
  const close = () => {
    if (wasOpenedHere(location.state)) void navigate(-1);
    else setParams(dashboardParams(filter, null), { replace: true });
  };

  const newMachine = (
    <ButtonLink to="/machines/new">
      <Plus size={16} aria-hidden="true" />
      New machine
    </ButtonLink>
  );
  const plural = (count: number) => `${count} ${count === 1 ? 'machine' : 'machines'}`;

  return (
    <>
      <PageHeader
        title="Machines"
        description="The machines being built, each with its own assembly instructions, quality checks and final inspection."
        actions={newMachine}
      />
      <MachinesTabs current="dashboard" count={all?.length ?? null} />
      {dashboard.isPending || settings.isPending ? (
        <PageLoading label="Loading the dashboard…" header={false} />
      ) : dashboard.isError ? (
        <LoadError
          title="We couldn't load the dashboard"
          message={errorMessage(dashboard.error)}
          onRetry={() => void dashboard.refetch()}
          retrying={dashboard.isFetching}
        />
      ) : dashboard.data.length === 0 ? (
        <EmptyState
          icon={Factory}
          title="No machines yet"
          hint="Make one for each machine you build. Its progress shows here as its steps are signed and its checks are filled in."
          action={newMachine}
        />
      ) : (
        <div className="space-y-4">
          <DashboardTiles totals={totals} assembly={assembly} />
          <div role="search" className="flex flex-wrap items-center gap-2 pt-2">
            <div className="relative w-full sm:w-auto sm:min-w-56 sm:flex-1">
              <Search
                size={16}
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-500"
              />
              <input
                type="search"
                aria-label="Search machines"
                placeholder="Machine ID or S/N"
                autoComplete="off"
                spellCheck={false}
                value={filter.query}
                onChange={(event) => setFilter({ ...filter, query: event.target.value })}
                className={clsx(INPUT, 'h-9 pl-9')}
              />
            </div>
            <div className="w-full sm:w-40">
              <select
                aria-label="Machine model"
                value={filter.model}
                onChange={(event) => setFilter({ ...filter, model: event.target.value })}
                className={clsx(INPUT, 'h-9')}
              >
                <option value="">All models</option>
                {modelOptions.map((model) => (
                  <option key={model.code} value={model.code}>
                    {model.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="w-full sm:w-52">
              <select
                aria-label="Status"
                value={filter.stage}
                onChange={(event) =>
                  setFilter({ ...filter, stage: event.target.value as DashboardFilter['stage'] })
                }
                className={clsx(INPUT, 'h-9')}
              >
                <option value="">All statuses</option>
                {MACHINE_STAGES.map((stage) => (
                  <option key={stage} value={stage}>
                    {MACHINE_STAGE_LABELS[stage]}
                  </option>
                ))}
              </select>
            </div>
            <div className="w-full sm:w-52">
              <select
                aria-label="Order"
                value={filter.sort}
                onChange={(event) =>
                  setFilter({ ...filter, sort: event.target.value as DashboardSort })
                }
                className={clsx(INPUT, 'h-9')}
              >
                {DASHBOARD_SORTS.map((sort) => (
                  <option key={sort} value={sort}>
                    {DASHBOARD_SORT_LABELS[sort]}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p role="status" className="text-xs text-ink-500">
            {isFiltered(filter)
              ? `${rows.length} of ${plural(dashboard.data.length)}`
              : plural(dashboard.data.length)}
          </p>
          {rows.length > 0 ? (
            <>
              <DashboardList
                rows={rows}
                models={models}
                assembly={assembly}
                openHref={openHref}
                now={now}
              />
              <p className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-ink-500">
                <span>
                  {assembly
                    ? 'Progress = steps signed and checklist rows filled in, of everything the machine has.'
                    : 'Progress = checklist rows filled in, of every row of the machine’s checks.'}
                </span>
                {HEATS.map((heat) => (
                  <span key={heat} className="flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className={clsx('h-2 w-5 rounded-full', HEAT_BAR[heat])}
                    />
                    {HEAT_WORDS[heat]}
                  </span>
                ))}
                <span className="flex items-center gap-1.5">
                  <Hourglass size={12} aria-hidden="true" />
                  nothing signed or filled in for a week
                </span>
              </p>
            </>
          ) : (
            <EmptyState
              icon={SearchX}
              title="No machines match"
              hint="Try other words, or another model or status."
              action={
                <Button
                  variant="secondary"
                  onClick={() => setFilter({ query: '', model: '', stage: '', sort: filter.sort })}
                >
                  Clear search and filters
                </Button>
              }
            />
          )}
          {openedRow && (
            <OpenedMachine
              row={openedRow}
              models={models}
              assembly={assembly}
              position={openedIndex + 1}
              count={rows.length}
              onPrevious={step(-1)}
              onNext={step(1)}
              onClose={close}
              now={now}
            />
          )}
        </div>
      )}
    </>
  );
}

/** The models machines exist for, by name: filtering by any other would show nothing. */
function modelsIn(
  machines: readonly { modelCode: string }[],
  known: readonly MachineModel[] | undefined,
): MachineModel[] {
  return [...new Set(machines.map((machine) => machine.modelCode))]
    .map((code) => ({ code, name: modelName(known, code) }))
    .sort((a, b) => BY_NAME.compare(a.name, b.name));
}
