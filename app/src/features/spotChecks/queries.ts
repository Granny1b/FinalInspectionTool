/**
 * Starting a spot check: an inspection made on the fly on a machine (kind `spot`). Reading,
 * saving, finalising and deleting one go through the inspections' own requests (queries.ts there).
 */
import { InspectionSchema, type StartSpotCheckRequest } from '@modig/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch, ApiRequestError } from '../../lib/api';
import { inspectionKeys, type LoadedInspection } from '../inspections/queries';
import { machineKeys } from '../machines/queries';

/**
 * POST /api/inspections for a spot check on `machineId`: it is in progress, with its number, as
 * soon as the answer arrives. No client timeout, as for any create: giving up on one that went
 * through would invite a second.
 */
export function useStartSpotCheck() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (machineId: string): Promise<LoadedInspection> => {
      const request: StartSpotCheckRequest = { kind: 'spot', machineId };
      const { data, etag } = await apiFetch('/api/inspections', {
        method: 'POST',
        body: request,
        schema: InspectionSchema,
      });
      if (!etag) {
        throw new ApiRequestError(500, {
          error: 'internal',
          message: 'The server did not say which version of the spot check this is.',
        });
      }
      return { inspection: data, etag };
    },
    onSuccess: (created) => {
      // Its page opens straight from this answer instead of loading it again.
      queryClient.setQueryData(inspectionKeys.detail(created.inspection.id), created);
      // The machine's page lists it; the lists are fetched when they are next shown.
      void queryClient.invalidateQueries({ queryKey: machineKeys.all });
      void queryClient.invalidateQueries({ queryKey: inspectionKeys.list });
    },
  });
}
