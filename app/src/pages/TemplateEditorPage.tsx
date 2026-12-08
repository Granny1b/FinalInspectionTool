import { APP_NAME, finalInspectionTitle } from '@modig/shared';
import { FileClock } from 'lucide-react';
import { useState } from 'react';
import { Navigate, useParams } from 'react-router';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { EmptyState } from '../components/EmptyState';
import { PageHeader } from '../components/PageHeader';
import { LoadError, PageLoading } from '../components/PageStates';
import { PhotoFrame } from '../components/PhotoField';
import { templatePrintHref } from '../features/print/links';
import { Badge } from '../features/templates/Badge';
import { underItsTemplate } from '../features/templates/finalInspection';
import { Detail } from '../features/templates/FrontPage';
import { MachineHeader } from '../features/templates/MachineHeader';
import { MachineTemplateTiles } from '../features/templates/MachineTemplateTiles';
import { PublishedTemplateView } from '../features/templates/PublishedTemplateView';
import {
  assemblyHref,
  qualityCheckHref,
  templateFinalHref,
  templateHref,
  templateOverviewHref,
  useTemplateDetail,
  useTemplateRevision,
  useTemplates,
} from '../features/templates/queries';
import { TabIntro } from '../features/templates/TabIntro';
import { TemplateEditor } from '../features/templates/TemplateEditor';
import { TemplateNotFound } from '../features/templates/TemplateNotFound';
import { errorMessage, isMissing } from '../lib/api';
import { useAccess } from '../lib/useMe';
import { modelName, useSettings } from '../lib/useSettings';

/**
 * /templates/:id/overview — a machine template's landing page: admins edit its name, model and
 * picture; everyone else sees them. /templates/:id — its final inspection: contributors and
 * admins edit the draft; inspectors see the latest published revision. A quality check's or an
 * instruction's id leads to its own page.
 */
export function TemplateEditorPage({ part = 'checklist' }: { part?: 'overview' | 'checklist' }) {
  const { id = '' } = useParams();
  const { isAdmin, canWrite } = useAccess();
  // The template itself (its name, model and picture) is in effect as it is saved: an admin's.
  // Its final inspection is a draft that contributors write too.
  return (part === 'overview' ? isAdmin : canWrite) ? (
    <DraftEditor id={id} kind="final" part={part} />
  ) : (
    <LatestRevision id={id} part={part} />
  );
}

/**
 * The editor of a template's draft (contributors and admins), once loaded. `kind` is what the address is for: a
 * machine template at /templates/:id, a quality check under its machine template (`parentId`).
 * Anything else is sent to its own address.
 */
export function DraftEditor({
  id,
  kind,
  parentId,
  part,
}: {
  id: string;
  kind: 'final' | 'quality' | 'assembly';
  parentId?: string;
  /** A machine template's landing page, or its final inspection. */
  part?: 'overview' | 'checklist';
}) {
  const query = useTemplateDetail(id);
  // Bumped by Reload, so the editor starts over from the freshly loaded draft.
  const [opened, setOpened] = useState(0);

  // Once open, the editor stays even if a background refetch fails: it may hold unsaved work.
  if (query.data) {
    const { draft } = query.data.detail;
    if (draft.kind !== kind || (kind === 'quality' && draft.parentId !== parentId)) {
      return <Navigate to={templateHref(draft)} replace />;
    }
    return (
      <TemplateEditor
        key={`${id}:${opened}`}
        loaded={query.data}
        part={part}
        onReload={async () => {
          const result = await query.refetch();
          if (result.isError) return false;
          setOpened((count) => count + 1);
          return true;
        }}
      />
    );
  }
  const noun =
    kind === 'assembly'
      ? 'assembly instruction'
      : kind === 'quality'
        ? 'quality check'
        : part === 'overview'
          ? 'template'
          : 'final inspection';
  if (query.isPending) return <PageLoading label={`Loading the ${noun}…`} />;
  if (isMissing(query.error)) {
    return <TemplateNotFound what={noun === 'final inspection' ? 'template' : noun} />;
  }
  return (
    <LoadError
      title={`We couldn't load the ${noun}`}
      message={errorMessage(query.error)}
      onRetry={() => void query.refetch()}
      retrying={query.isFetching}
    />
  );
}

/** Inspectors work from published revisions only; drafts are for those who write them. */
function LatestRevision({ id, part }: { id: string; part: 'overview' | 'checklist' }) {
  const templates = useTemplates();
  const settings = useSettings();
  const summary = templates.data?.find((template) => template.id === id);
  const latest = summary?.publishedRevision ?? null;
  const revision = useTemplateRevision(
    id,
    summary?.kind === 'final' && part === 'checklist' ? latest : null,
  );

  const failed = templates.isError ? templates : revision.isError ? revision : null;
  if (failed) {
    return (
      <LoadError
        title="We couldn't load the template"
        message={errorMessage(failed.error)}
        onRetry={() => void failed.refetch()}
        retrying={failed.isFetching}
      />
    );
  }
  if (templates.isPending) return <PageLoading label="Loading the template…" />;
  if (!summary) return <TemplateNotFound />;
  if (summary.kind === 'quality' && summary.parentId) {
    return <Navigate to={qualityCheckHref(summary.parentId, summary.id)} replace />;
  }
  if (summary.kind === 'assembly') return <Navigate to={assemblyHref(summary.id)} replace />;
  const machineName = modelName(settings.data?.machineModels, summary.modelCode);
  if (part === 'overview') {
    // The landing page, read-only: what the machine template is and what it holds.
    return (
      <>
        <title>{`${machineName} – template · ${APP_NAME}`}</title>
        <MachineHeader
          templateId={id}
          modelCode={summary.modelCode}
          coverImageId={summary.coverImageId}
          tab="overview"
        />
        <TabIntro>
          The machine template of the {machineName}: its assembly instructions, quality checks and
          final inspection are kept under it, each on a tab of its own.
        </TabIntro>
        <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_19rem]">
          <div className="rounded-lg border border-ink-200 bg-surface">
            <div className="border-b border-ink-200 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-ink-900">Machine template</h2>
            </div>
            <div className="grid grid-cols-1 gap-x-6 gap-y-5 p-5 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
              <PhotoFrame imageId={summary.coverImageId} noun="cover photo" />
              <dl className="grid content-start gap-y-4 text-sm">
                <Detail label="Template name">{summary.name || 'Untitled template'}</Detail>
                <Detail label="Machine model">{machineName}</Detail>
              </dl>
            </div>
          </div>
          <MachineTemplateTiles templateId={id} modelCode={summary.modelCode} />
        </div>
      </>
    );
  }
  const title = finalInspectionTitle(summary.name);
  const breadcrumbs = (
    <Breadcrumbs
      items={[
        { to: '/templates', label: 'Templates' },
        { to: templateOverviewHref(id), label: machineName },
        { to: templateFinalHref(id), label: 'Final inspection' },
      ]}
    />
  );
  if (latest === null) {
    return (
      <>
        {breadcrumbs}
        <div className="mt-2">
          <PageHeader title={title} />
        </div>
        <EmptyState
          icon={FileClock}
          title="Not published yet"
          hint="This model has no published final inspection yet. It is shown here once a revision is published."
        />
      </>
    );
  }
  if (!revision.data) return <PageLoading label="Loading the final inspection…" />;
  return (
    <PublishedTemplateView
      // Under the machine template's name, model and picture as they are now.
      template={underItsTemplate(revision.data, summary)}
      top={breadcrumbs}
      title={title}
      description="The latest published revision: what a machine gets as its final inspection."
      badges={<Badge tone="ok">Rev {latest}</Badge>}
      printHref={templatePrintHref(id)}
    />
  );
}
