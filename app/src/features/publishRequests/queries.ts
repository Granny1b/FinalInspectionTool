/**
 * Server state for publish requests: a contributor asks for a draft to be published, an admin
 * signs it off (by publishing it, features/templates/queries.ts) or sends it back.
 */
import {
  PublishRequestListSchema,
  PublishRequestSchema,
  PublishRequestSummarySchema,
  type PublishRequest,
} from '@modig/shared';
import { skipToken, useQuery, type QueryClient } from '@tanstack/react-query';
import { apiFetch, ApiRequestError } from '../../lib/api';

export const publishRequestKeys = {
  all: ['publish-requests'] as const,
  list: ['publish-requests', 'list'] as const,
  summary: ['publish-requests', 'summary'] as const,
};

/** Requests come from other people: the list is refreshed this often. */
const REFRESH_MS = 60_000;
/** The sidebar's count is on every page, so it asks less often. */
const COUNT_REFRESH_MS = 5 * 60_000;
const WRITE_TIMEOUT_MS = 30_000;

const requestPath = (templateId: string, step: 'request' | 'return') =>
  `/api/templates/${encodeURIComponent(templateId)}/publish/${step}`;

/** Every request, the waiting ones first (contributors and admins). */
export function usePublishRequests() {
  return useQuery({
    queryKey: publishRequestKeys.list,
    queryFn: async ({ signal }) =>
      (await apiFetch('/api/publish-requests', { schema: PublishRequestListSchema, signal })).data,
    refetchInterval: REFRESH_MS,
  });
}

/**
 * How many wait for the signed-in user, for the sidebar: an admin's to sign off, a contributor's
 * own that were sent back. Idle for inspectors.
 */
export function useWaitingPublishRequests(enabled: boolean) {
  return useQuery({
    queryKey: publishRequestKeys.summary,
    queryFn: enabled
      ? async ({ signal }) =>
          (
            await apiFetch('/api/publish-requests/summary', {
              schema: PublishRequestSummarySchema,
              signal,
            })
          ).data.waiting
      : skipToken,
    refetchInterval: COUNT_REFRESH_MS,
  });
}

/** The list and the sidebar's count are read again: a request was made, answered or withdrawn. */
export function refreshPublishRequests(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: publishRequestKeys.all });
}

/** Asks for the draft the user is looking at (`ifMatch`) to be published. */
export async function requestPublish(
  templateId: string,
  ifMatch: string,
  changeNote: string,
): Promise<PublishRequest> {
  const note = changeNote.trim();
  return (
    await apiFetch(requestPath(templateId, 'request'), {
      method: 'POST',
      body: note ? { changeNote: note } : {},
      ifMatch,
      schema: PublishRequestSchema,
      signal: AbortSignal.timeout(WRITE_TIMEOUT_MS),
    })
  ).data;
}

/** Withdraws a request, or puts away one that was sent back. Already gone counts as done. */
export async function withdrawPublishRequest(templateId: string): Promise<void> {
  await apiFetch(requestPath(templateId, 'request'), {
    method: 'DELETE',
    signal: AbortSignal.timeout(WRITE_TIMEOUT_MS),
  }).catch((error: unknown) => {
    if (!(error instanceof ApiRequestError && error.status === 404)) throw error;
  });
}

/** An admin sends a waiting request back, saying what needs to change. */
export async function returnPublishRequest(
  templateId: string,
  comment: string,
): Promise<PublishRequest> {
  return (
    await apiFetch(requestPath(templateId, 'return'), {
      method: 'POST',
      body: { comment },
      schema: PublishRequestSchema,
      signal: AbortSignal.timeout(WRITE_TIMEOUT_MS),
    })
  ).data;
}
