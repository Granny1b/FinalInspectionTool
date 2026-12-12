import type { PublishRequestEntry } from '@modig/shared';
import { useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { CircleCheck, GitCompareArrows, LoaderCircle, Pencil, Undo2, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button, ButtonLink } from '../components/Button';
import { Callout } from '../components/Callout';
import { EmptyState } from '../components/EmptyState';
import { PageHeader } from '../components/PageHeader';
import { LoadError, PageLoading } from '../components/PageStates';
import { documentTitle, editorHref, KIND_LABELS } from '../features/compare/documents';
import { compareHref } from '../features/compare/links';
import {
  refreshPublishRequests,
  usePublishRequests,
  withdrawPublishRequest,
} from '../features/publishRequests/queries';
import { Badge } from '../features/templates/Badge';
import { documentModelLabel, templateKeys, useTemplates } from '../features/templates/queries';
import { errorMessage } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { useAccess, useCurrentUser } from '../lib/useMe';
import { usePersonName } from '../lib/usePeople';
import { useSettings } from '../lib/useSettings';

/**
 * /publish-requests (contributors and admins): the drafts a contributor asked to have published.
 * An admin reviews what each would change (the Compare page) and publishes it or sends it back
 * there; a contributor sees which of theirs wait and which came back, with what needs to change.
 */
export function PublishRequestsPage() {
  const requests = usePublishRequests();
  const queryClient = useQueryClient();
  const { isAdmin } = useAccess();
  const [withdrawing, setWithdrawing] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  if (requests.isPending) return <PageLoading label="Loading the publish requests…" />;
  if (requests.isError) {
    return (
      <LoadError
        title="We couldn't load the publish requests"
        message={errorMessage(requests.error)}
        onRetry={() => void requests.refetch()}
        retrying={requests.isFetching}
      />
    );
  }

  async function withdraw(templateId: string) {
    setProblem(null);
    setWithdrawing(templateId);
    try {
      await withdrawPublishRequest(templateId);
      await Promise.all([
        refreshPublishRequests(queryClient),
        // The document's own page says it waits, too.
        queryClient.invalidateQueries({ queryKey: templateKeys.detail(templateId) }),
      ]);
    } catch (failure) {
      setProblem(`That did not work. ${errorMessage(failure)}`);
    } finally {
      setWithdrawing(null);
    }
  }

  const waiting = requests.data.filter((request) => request.status === 'pending');
  const returned = requests.data.filter((request) => request.status === 'returned');
  return (
    <>
      <PageHeader
        title="Publish requests"
        description={
          isAdmin
            ? 'Drafts that a contributor asks to have published. Review what each one changes, then publish it or send it back with what needs to change.'
            : 'Drafts waiting for an admin to publish them, and the ones an admin sent back. Nothing reaches the machines before an admin has published it.'
        }
      />
      {problem && (
        <div className="mb-5">
          <Callout tone="error" role="alert" onDismiss={() => setProblem(null)}>
            {problem}
          </Callout>
        </div>
      )}
      {requests.data.length === 0 ? (
        <EmptyState
          icon={CircleCheck}
          title={isAdmin ? 'Nothing to sign off' : 'No publish requests'}
          hint={
            isAdmin
              ? 'When a contributor asks for a draft to be published, it is listed here.'
              : 'Write a draft, then choose Request publish in its editor: it is listed here until an admin has published it.'
          }
        />
      ) : (
        <div className="space-y-8">
          <RequestList
            title="Waiting for sign-off"
            empty="Nothing is waiting."
            requests={waiting}
            withdrawing={withdrawing}
            onWithdraw={(id) => void withdraw(id)}
          />
          {returned.length > 0 && (
            <RequestList
              title="Sent back"
              empty=""
              requests={returned}
              withdrawing={withdrawing}
              onWithdraw={(id) => void withdraw(id)}
            />
          )}
        </div>
      )}
    </>
  );
}

function RequestList({
  title,
  empty,
  requests,
  withdrawing,
  onWithdraw,
}: {
  title: string;
  empty: string;
  requests: PublishRequestEntry[];
  withdrawing: string | null;
  onWithdraw: (templateId: string) => void;
}) {
  return (
    <section aria-label={title}>
      <h2 className="flex items-center gap-2 text-sm font-semibold text-ink-900">
        {title}
        <span className="text-xs font-medium text-ink-500 tabular-nums">{requests.length}</span>
      </h2>
      {requests.length === 0 ? (
        <p className="mt-2 text-sm text-ink-500">{empty}</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {requests.map((request) => (
            <RequestCard
              key={request.templateId}
              request={request}
              busy={withdrawing === request.templateId}
              onWithdraw={() => onWithdraw(request.templateId)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function RequestCard({
  request,
  busy,
  onWithdraw,
}: {
  request: PublishRequestEntry;
  busy: boolean;
  onWithdraw: () => void;
}) {
  const personName = usePersonName();
  const settings = useSettings();
  const templates = useTemplates();
  const { isAdmin } = useAccess();
  const me = useCurrentUser();
  const pending = request.status === 'pending';
  const mine = request.requestedBy.toLowerCase() === me.email.toLowerCase();
  const title = documentTitle(request);
  const edit = editorHref(templates.data ?? [], { ...request, id: request.templateId });
  const compare = compareHref(request.templateId, request.publishedRevision ?? undefined, 'draft');
  return (
    <li
      className={clsx(
        'rounded-lg border bg-surface p-4 sm:p-5',
        pending ? 'border-ink-200' : 'border-nok-border',
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-80">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-500">
            {pending ? <Badge tone="brand">Waiting</Badge> : <Badge tone="nok">Sent back</Badge>}
            <span>
              {KIND_LABELS[request.kind]} ·{' '}
              {documentModelLabel(templates.data ?? [], settings.data?.machineModels, request)}
            </span>
            <span>
              ·{' '}
              {request.publishedRevision === null
                ? `First revision (Rev ${request.draftRevision})`
                : `Rev ${request.publishedRevision} → Rev ${request.draftRevision}`}
            </span>
          </p>
          <p className="mt-2">
            <Link
              to={edit}
              className="text-[0.9375rem] font-semibold text-ink-900 underline-offset-2 hover:underline"
            >
              {title}
            </Link>
          </p>
          {request.changeNote && (
            <blockquote className="mt-2 border-l-2 border-ink-200 pl-3 text-sm leading-6 wrap-break-word whitespace-pre-line text-ink-800">
              {request.changeNote}
            </blockquote>
          )}
          <p className="mt-2 text-xs text-ink-500">
            Requested by {mine ? 'you' : personName(request.requestedBy)} ·{' '}
            {formatDateTime(request.requestedAt)}
            {request.updatedAt > request.requestedAt &&
              ` · draft edited since (${formatDateTime(request.updatedAt)}, ${personName(request.updatedBy)})`}
          </p>
          {!pending && (
            <div className="mt-3 rounded-md border border-nok-border bg-nok-bg px-3 py-2 text-sm text-ink-900">
              <p className="text-xs font-medium text-nok-fg">
                Sent back by {request.returnedBy ? personName(request.returnedBy) : 'an admin'}
                {request.returnedAt && ` · ${formatDateTime(request.returnedAt)}`}
              </p>
              {request.comment && (
                <p className="mt-1 wrap-break-word whitespace-pre-line">{request.comment}</p>
              )}
            </div>
          )}
          {pending && !request.hasUnpublishedChanges && (
            <p className="mt-2 text-xs text-ink-500">
              The draft now reads the same as the latest revision: nothing is left to publish.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {pending ? (
            <ButtonLink variant={isAdmin ? 'primary' : 'secondary'} to={compare}>
              <GitCompareArrows size={16} aria-hidden="true" />
              {isAdmin ? 'Review changes' : 'See changes'}
            </ButtonLink>
          ) : (
            <ButtonLink variant="primary" to={edit}>
              <Pencil size={16} aria-hidden="true" />
              Open the draft
            </ButtonLink>
          )}
          {/* Theirs to take back, or any writer's: the draft is shared. An admin answers one
              instead (publishes it or sends it back) where its changes are shown. */}
          {(mine || !isAdmin || !pending) && (
            <Button variant="secondary" onClick={onWithdraw} disabled={busy}>
              {busy ? (
                <LoaderCircle size={16} aria-hidden="true" className="animate-spin" />
              ) : pending ? (
                <Undo2 size={16} aria-hidden="true" />
              ) : (
                <X size={16} aria-hidden="true" />
              )}
              {pending ? 'Withdraw' : 'Dismiss'}
            </Button>
          )}
        </div>
      </div>
    </li>
  );
}
