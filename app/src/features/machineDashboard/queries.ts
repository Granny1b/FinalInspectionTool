/** Server state for the machines' dashboard (shared/src/machineDashboard.ts). */
import { MachineDashboardSchema } from '@modig/shared';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import { machineKeys } from '../machines/queries';

/** Under the machines' key: whatever changes a machine brings the dashboard up to date too. */
export const dashboardKey = [...machineKeys.all, 'dashboard'] as const;

/** People sign steps and fill in checks on other screens: brought up to date this often. */
const REFRESH_MS = 60_000;

/** Every machine with its checks and assembly instructions, kept up to date while it is open. */
export function useMachineDashboard() {
  return useQuery({
    queryKey: dashboardKey,
    queryFn: async ({ signal }) =>
      (await apiFetch('/api/machines?view=dashboard', { schema: MachineDashboardSchema, signal }))
        .data,
    refetchInterval: REFRESH_MS,
  });
}
