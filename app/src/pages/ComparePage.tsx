import {
  APP_NAME,
  diffTemplates,
  validateForPublish,
  type Template,
  type TemplateRevisionInfo,
} from '@modig/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { CircleCheck, GitCompareArrows, Pencil, SearchX } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { ButtonLink } from '../components/Button';
import { Callout } from '../components/Callout';
import { EmptyState } from '../components/EmptyState';
import { INPUT } from '../components/Field';
import { PageHeader } from '../components/PageHeader';
import { LoadError, PageLoading } from '../components/PageStates';
import { CompareView } from '../features/compare/CompareView';
import {
  compareGroups,
  documentTitle,
  editorHref,
  KIND_LABELS,
} from '../features/compare/documents';
import { compareHref, type CompareVersion } from '../features/compare/links';
import { summaryParts } from '../features/compare/summary';
import { comparedVersions } from '../features/compare/versions';
import { PublishRequestBanner } from '../features/publishRequests/PublishRequestBanner';
import {
  refreshPublishRequests,
  withdrawPublishRequest,
} from '../features/publishRequests/queries';
import { SendBackDialog } from '../features/publishRequests/SendBackDialog';
import { Badge } from '../features/templates/Badge';
import { PublishDialog } from '../features/templates/PublishDialog';
import {
  fetchTemplate,
  publishDraft,
  templateKeys,
  useTemplateRevision,
  documentModelLabel,
  useTemplates,
} from '../features/templates/queries';
import { errorMessage, isMissing } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { useAccess } from '../lib/useMe';
import { usePersonName } from '../lib/usePeople';
import { useSettings } from '../lib/useSettings';

/**
 * /compare and /compare/:id?from=n&to=n|draft (contributors and admins): two versions of a
 * document side by side. Pick the document, then the two versions: by default what would be
 * published (the draft beside the latest revision), or the two latest revisions when the draft
 * has nothing new. Where a contributor asked for the draft to be published, an admin publishes
 * it or sends it back from here, having seen exactly what changes.
 */
export function ComparePage() {
  const { id } = useParams();
  const templates = useTemplates();
  const settings = useSettings();
  const navigate = useNavigate();
  const groups = useMemo(
    () => compareGroups(templates.data ?? [], settings.data?.machineModels),
    [templates.data, settings.data],
  );
  const pickerId = useId();

  const picker = (
    <div className="min-w-0 flex-1 basis-72">
      <label htmlFor={pickerId} className="block text-xs font-medium text-ink-600">
        Document
      </label>
      <select
        id={pickerId}
        value={id ?? ''}
        onChange={(event) => void navigate(compareHref(event.target.value || undefined))}
        disabled={templates.isPending}
        className={clsx(INPUT, 'mt-1 h-9')}
      >
        <option value="">Choose a document…</option>
        {groups.map((group) => (
          <optgroup key={group.key} label={group.label}>
            {group.documents.map((document) => (
              <option key={document.id} value={document.id}>
                {document.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </div>
  );

  return (
    <>
      <PageHeader
        title="Compare"
        description="Two versions of a document side by side: what changed between revisions, or what a draft would change once it is published."
      />
      {templates.isError ? (
        <LoadError
          title="We couldn't load the documents"
          message={errorMessage(templates.error)}
          onRetry={() => void templates.refetch()}
          retrying={templates.isFetching}
        />
      ) : id ? (
        // Remounted for another document: its versions and what was said about them start over.
        <Comparison key={id} id={id} picker={picker} />
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">{picker}</div>
          <div className="mt-6">
            <EmptyState
              icon={GitCompareArrows}
              title="Choose a document to compare"
              hint="An assembly instruction, a quality check or a final inspection. Its draft is then shown beside its latest revision, and any two of its revisions can be compared."
            />
          </div>
        </>
      )}
    </>
  );
}

const versionLabel = (version: CompareVersion) =>
  version === 'draft' ? 'Draft' : `Rev ${version}`;

/**
 * A document's draft with its ETag and revisions, read for comparing (not the editor's copy).
 * Loaded afresh on every visit and never kept, as the editor's is: the editor's saves do not
 * reach this copy, so a kept one showed the draft from before a fix made a moment ago, and
 * Publish from here was refused over its outdated ETag.
 */
function useCompared(id: string) {
  return useQuery({
    queryKey: [...templateKeys.detail(id), 'compare'],
    queryFn: ({ signal }) => fetchTemplate(id, signal),
    staleTime: 0,
    gcTime: 0,
  });
}

function Comparison({ id, picker }: { id: string; picker: React.ReactNode }) {
  const [params, setParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { isAdmin } = useAccess();
  const personName = usePersonName();
  const settings = useSettings();
  const templates = useTemplates();
  const loaded = useCompared(id);
  const fromId = useId();
  const toId = useId();
  const [showUnchanged, setShowUnchanged] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [sendingBack, setSendingBack] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [published, setPublished] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const detail = loaded.data?.detail;
  // Newest first, as the history lists them.
  const revisions = useMemo(() => detail?.revisions ?? [], [detail]);
  const numbers = revisions.map((revision) => revision.revision);
  const latest = numbers[0] ?? null;
  // The newer side: as asked, else what would be published, else the latest revision. The older
  // side: as asked, else the revision before the newer one; none means everything is new.
  const { from, to } = comparedVersions(params, numbers, detail?.hasUnpublishedChanges ?? false);

  const fromRevision = useTemplateRevision(id, detail ? from : null);
  const toRevision = useTemplateRevision(id, detail && to !== 'draft' ? to : null);
  const older: Template | null | undefined = from === null ? null : fromRevision.data;
  const newer: Template | undefined = to === 'draft' ? detail?.draft : toRevision.data;
  const diff = useMemo(
    () => (older !== undefined && newer ? diffTemplates(older, newer) : null),
    [older, newer],
  );

  if (loaded.isPending) {
    return (
      <>
        <div className="flex flex-wrap items-end gap-3">{picker}</div>
        <PageLoading label="Loading the document…" header={false} />
      </>
    );
  }
  if (loaded.isError || !detail) {
    return (
      <>
        <div className="mb-6 flex flex-wrap items-end gap-3">{picker}</div>
        {isMissing(loaded.error) ? (
          <EmptyState
            icon={SearchX}
            title="This document doesn’t exist"
            hint="The link may be mistyped, or the document was deleted. Choose another one above."
          />
        ) : (
          <LoadError
            title="We couldn't load the document"
            message={errorMessage(loaded.error)}
            onRetry={() => void loaded.refetch()}
            retrying={loaded.isFetching}
          />
        )}
      </>
    );
  }

  const { draft } = detail;
  const title = documentTitle(draft);
  const model = documentModelLabel(templates.data ?? [], settings.data?.machineModels, draft);
  const edit = editorHref(templates.data ?? [], draft);
  const request = to === 'draft' ? detail.publishRequest : undefined;
  const issues = validateForPublish(draft);
  const revisionFailed = fromRevision.isError
    ? fromRevision
    : toRevision.isError
      ? toRevision
      : null;

  const choose = (next: { from?: number | null; to?: CompareVersion }) => {
    // From the address as it is now, not as it was when this was drawn: a second choice made
    // before the first one is on screen keeps the first.
    const now = comparedVersions(
      new URLSearchParams(window.location.search),
      numbers,
      detail.hasUnpublishedChanges,
    );
    const nextFrom = 'from' in next ? next.from : now.from;
    const nextTo = next.to ?? now.to;
    setPublished(null);
    setParams(
      { ...(nextFrom != null && { from: String(nextFrom) }), to: String(nextTo) },
      { replace: true },
    );
  };

  const describe = (version: CompareVersion): string | undefined => {
    if (version === 'draft') {
      return `Last saved ${formatDateTime(draft.updatedAt)} by ${personName(draft.updatedBy)}`;
    }
    const info = revisions.find((revision) => revision.revision === version);
    return info && publishedLine(info, personName);
  };

  async function publish(changeNote: string) {
    const revision = draft.revision;
    await publishDraft(id, loaded.data!.etag, changeNote);
    // What was the draft is now the latest revision: shown beside the one before it.
    setPublished(revision);
    setParams({ ...(latest !== null && { from: String(latest) }), to: String(revision) });
    await Promise.all([
      loaded.refetch(),
      queryClient.invalidateQueries({ queryKey: templateKeys.list }),
      refreshPublishRequests(queryClient),
    ]);
  }

  async function withdraw() {
    setProblem(null);
    setWithdrawing(true);
    try {
      await withdrawPublishRequest(id);
      await Promise.all([loaded.refetch(), refreshPublishRequests(queryClient)]);
    } catch (failure) {
      setProblem(`That did not work. ${errorMessage(failure)}`);
    } finally {
      setWithdrawing(false);
    }
  }

  const summary = diff ? summaryParts(diff.counts, diff.kind) : [];
  return (
    <>
      <title>{`Compare – ${title} · ${APP_NAME}`}</title>
      <div className="flex flex-wrap items-end gap-3">
        {picker}
        <div className="basis-44">
          <label htmlFor={fromId} className="block text-xs font-medium text-ink-600">
            Older version
          </label>
          <select
            id={fromId}
            value={from ?? ''}
            onChange={(event) =>
              choose({ from: event.target.value ? Number(event.target.value) : null })
            }
            className={clsx(INPUT, 'mt-1 h-9')}
          >
            <option value="">Nothing (all of it is new)</option>
            {numbers.map((number) => (
              <option key={number} value={number}>
                Rev {number}
              </option>
            ))}
          </select>
        </div>
        <div className="basis-64">
          <label htmlFor={toId} className="block text-xs font-medium text-ink-600">
            Newer version
          </label>
          <select
            id={toId}
            value={String(to)}
            onChange={(event) =>
              choose({ to: event.target.value === 'draft' ? 'draft' : Number(event.target.value) })
            }
            className={clsx(INPUT, 'mt-1 h-9')}
          >
            <option value="draft">
              Draft{detail.hasUnpublishedChanges ? ' (unpublished changes)' : ''}
            </option>
            {numbers.map((number) => (
              <option key={number} value={number}>
                Rev {number}
                {number === latest ? ' (latest)' : ''}
              </option>
            ))}
          </select>
        </div>
        <ButtonLink variant="secondary" to={edit}>
          <Pencil size={16} aria-hidden="true" />
          Open in the editor
        </ButtonLink>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="text-lg font-semibold tracking-tight text-ink-900">{title}</h2>
        <span className="text-sm text-ink-500">
          {KIND_LABELS[draft.kind]} · {model}
        </span>
        {latest === null ? (
          <Badge>Not published</Badge>
        ) : (
          <Badge tone="ok">Published Rev {latest}</Badge>
        )}
      </div>

      <div className="mt-4 space-y-3 empty:hidden">
        {request && (
          <PublishRequestBanner
            request={request}
            revision={draft.revision}
            onPublish={
              isAdmin && detail.hasUnpublishedChanges
                ? () => {
                    setProblem(null);
                    // What is incomplete is fixed where it is written.
                    if (issues.length > 0) {
                      setProblem(
                        `The draft has ${issues.length === 1 ? 'a problem' : `${issues.length} problems`} to fix before it can be published. Open it in the editor to see ${issues.length === 1 ? 'it' : 'them'}.`,
                      );
                    } else setPublishing(true);
                  }
                : undefined
            }
            onSendBack={isAdmin ? () => setSendingBack(true) : undefined}
            onWithdraw={() => void withdraw()}
            busy={withdrawing}
          />
        )}
        {problem && (
          <Callout tone="error" role="alert" onDismiss={() => setProblem(null)}>
            {problem}
          </Callout>
        )}
        {published !== null && (
          <Callout tone="success" role="status" onDismiss={() => setPublished(null)}>
            <strong className="font-semibold">Published revision {published}.</strong> It is shown
            here beside the revision before it.
          </Callout>
        )}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        {/* Announced: what choosing other versions found. */}
        <p role="status" className="text-sm text-ink-700">
          {!diff
            ? 'Comparing…'
            : diff.identical
              ? `${versionLabel(to)} reads the same as ${from === null ? 'nothing' : versionLabel(from)}.`
              : from === null
                ? `Nothing to compare ${versionLabel(to)} with: all of it is new.`
                : summary.join(' · ')}
        </p>
        <label className="flex items-center gap-2 text-sm text-ink-700">
          <input
            type="checkbox"
            checked={showUnchanged}
            onChange={(event) => setShowUnchanged(event.target.checked)}
            className="size-4 accent-brand-600"
          />
          Show what did not change
        </label>
      </div>

      <div className="mt-3">
        {revisionFailed ? (
          <LoadError
            title="We couldn't load this revision"
            message={errorMessage(revisionFailed.error)}
            onRetry={() => void revisionFailed.refetch()}
            retrying={revisionFailed.isFetching}
          />
        ) : !diff ? (
          <PageLoading label="Loading the versions…" header={false} />
        ) : diff.identical && !showUnchanged ? (
          <EmptyState
            icon={CircleCheck}
            title="No differences"
            hint={
              to === 'draft'
                ? 'The draft reads the same as this revision: there is nothing to publish.'
                : 'These two versions read the same.'
            }
          />
        ) : (
          <CompareView
            diff={diff}
            beforeLabel={from === null ? 'Nothing' : versionLabel(from)}
            afterLabel={versionLabel(to)}
            beforeDetail={from === null ? 'Never published before' : describe(from)}
            afterDetail={describe(to)}
            showUnchanged={showUnchanged}
          />
        )}
      </div>

      {publishing && (
        <PublishDialog
          revision={draft.revision}
          initialNote={request?.changeNote ?? ''}
          issues={[]}
          nameBlank={false}
          description="What you compared is published as it is. A published revision can’t be changed: later edits go into the next one."
          // Nothing is edited here: the draft is published as it was read.
          flush={() => Promise.resolve({ status: 'saved' })}
          publish={publish}
          onIssues={() =>
            setProblem(
              'The draft has problems to fix before it can be published. Open it in the editor to see them.',
            )
          }
          onConflict={() => {
            setProblem(
              'The draft was changed while you were reading it, so nothing was published. The comparison now shows the draft as it is: read it again, then publish.',
            );
            void loaded.refetch();
          }}
          onClose={() => setPublishing(false)}
        />
      )}
      {sendingBack && request && (
        <SendBackDialog
          templateId={id}
          requester={personName(request.requestedBy)}
          onSent={() => {
            void loaded.refetch();
            void refreshPublishRequests(queryClient);
          }}
          onClose={() => setSendingBack(false)}
        />
      )}
    </>
  );
}

/** "Published 2026-11-02 08:15 by Boss, requested by Elin Berg". */
function publishedLine(info: TemplateRevisionInfo, personName: (email: string) => string): string {
  const requested = info.requestedBy ? `, requested by ${personName(info.requestedBy)}` : '';
  return `Published ${formatDateTime(info.publishedAt)} by ${personName(info.publishedBy)}${requested}`;
}
