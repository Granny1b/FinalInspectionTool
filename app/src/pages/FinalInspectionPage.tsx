import { finalInspectionTitle } from '@modig/shared';
import { FileClock } from 'lucide-react';
import { Navigate, useParams } from 'react-router';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { EmptyState } from '../components/EmptyState';
import { PageHeader } from '../components/PageHeader';
import { LoadError, PageLoading } from '../components/PageStates';
import { templatePrintHref } from '../features/print/links';
import { Badge } from '../features/templates/Badge';
import { underItsTemplate } from '../features/templates/finalInspection';
import { PublishedTemplateView } from '../features/templates/PublishedTemplateView';
import {
  finalInspectionsHref,
  templateHref,
  templateOverviewHref,
  useTemplateRevision,
  useTemplates,
} from '../features/templates/queries';
import { TemplateNotFound } from '../features/templates/TemplateNotFound';
import { errorMessage } from '../lib/api';
import { useAccess } from '../lib/useMe';
import { modelName, useSettings } from '../lib/useSettings';
import { DraftEditor } from './TemplateEditorPage';

/**
 * /templates/:id/final-inspections/:fiId — a final inspection kept under machine template :id.
 * Contributors and admins edit its draft; inspectors see its latest published revision.
 */
export function FinalInspectionPage() {
  const { id = '', fiId = '' } = useParams();
  const { canWrite } = useAccess();
  return canWrite ? (
    <DraftEditor id={fiId} kind="final" parentId={id} />
  ) : (
    <LatestFinalInspection parentId={id} id={fiId} />
  );
}

/** Inspectors work from published revisions only; drafts are for those who write them. */
function LatestFinalInspection({ parentId, id }: { parentId: string; id: string }) {
  const templates = useTemplates();
  const settings = useSettings();
  const summary = templates.data?.find((template) => template.id === id);
  const latest = summary?.kind === 'final' ? summary.publishedRevision : null;
  const revision = useTemplateRevision(id, latest);

  const failed = templates.isError ? templates : revision.isError ? revision : null;
  if (failed) {
    return (
      <LoadError
        title="We couldn't load the final inspection"
        message={errorMessage(failed.error)}
        onRetry={() => void failed.refetch()}
        retrying={failed.isFetching}
      />
    );
  }
  if (templates.isPending) return <PageLoading label="Loading the final inspection…" />;
  if (!summary) return <TemplateNotFound what="final inspection" />;
  if (summary.kind !== 'final' || summary.parentId !== parentId) {
    return <Navigate to={templateHref(summary)} replace />;
  }
  const breadcrumbs = (
    <Breadcrumbs
      items={[
        { to: '/templates', label: 'Templates' },
        {
          to: templateOverviewHref(parentId),
          label: modelName(settings.data?.machineModels, summary.modelCode),
        },
        { to: finalInspectionsHref(parentId), label: 'Final inspections' },
      ]}
    />
  );
  if (latest === null) {
    return (
      <>
        {breadcrumbs}
        <div className="mt-2">
          <PageHeader title={finalInspectionTitle(summary.name)} />
        </div>
        <EmptyState
          icon={FileClock}
          title="Not published yet"
          hint="This final inspection is still being written. It is shown here once a revision is published."
        />
      </>
    );
  }
  if (!revision.data) return <PageLoading label="Loading the final inspection…" />;
  return (
    <PublishedTemplateView
      // For its machine template's model and with its picture as they are now (the list has both).
      template={underItsTemplate(revision.data, summary)}
      top={breadcrumbs}
      title={finalInspectionTitle(revision.data.name)}
      description="The latest published revision: what a machine gets as this final inspection."
      badges={<Badge tone="ok">Rev {latest}</Badge>}
      printHref={templatePrintHref(id)}
    />
  );
}
