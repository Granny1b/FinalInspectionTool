import { finalInspectionTitle, hasRole } from '@modig/shared';
import { Navigate, useParams } from 'react-router';
import { BackLink } from '../components/BackLink';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { LoadError, PageLoading } from '../components/PageStates';
import { templatePrintHref } from '../features/print/links';
import { Badge } from '../features/templates/Badge';
import { PublishedTemplateView } from '../features/templates/PublishedTemplateView';
import {
  assemblyHref,
  finalInspectionHref,
  parseRevision,
  qualityCheckHref,
  qualityChecksHref,
  templateFinalHref,
  templateOverviewHref,
  useTemplateRevision,
  useTemplates,
} from '../features/templates/queries';
import { TemplateNotFound } from '../features/templates/TemplateNotFound';
import { errorMessage, isMissing } from '../lib/api';
import { useCurrentUser } from '../lib/useMe';
import { modelName, useSettings } from '../lib/useSettings';

/**
 * /templates/:id/revisions/:revision, and a quality check's at
 * /templates/:id/quality-checks/:qcId/revisions/:revision, and an assembly instruction's at
 * /assembly/:id/revisions/:revision — one published revision, read-only (from the revision
 * history).
 */
export function TemplateRevisionPage({ assembly = false }: { assembly?: boolean }) {
  const { id = '', qcId, revision: param = '' } = useParams();
  const templateId = qcId ?? id;
  const canWrite = hasRole(useCurrentUser().roles, 'contributor');
  const number = parseRevision(param);
  const revision = useTemplateRevision(templateId, number);
  const templates = useTemplates();
  const settings = useSettings();
  // Only to say whether this is the latest revision; the page works without it.
  const summary = templates.data?.find((template) => template.id === templateId);
  const latest = summary?.publishedRevision;

  if (number === null) return <TemplateNotFound what="revision" />;
  if (revision.isPending) return <PageLoading label="Loading the revision…" />;
  if (revision.isError) {
    return isMissing(revision.error) ? (
      <TemplateNotFound what="revision" />
    ) : (
      <LoadError
        title="We couldn't load this revision"
        message={errorMessage(revision.error)}
        onRetry={() => void revision.refetch()}
        retrying={revision.isFetching}
      />
    );
  }

  const { kind, parentId } = revision.data;
  // Each kind at its own address.
  if ((kind === 'assembly') !== assembly) {
    return (
      <Navigate
        to={`${kind === 'assembly' ? assemblyHref(templateId) : `/templates/${templateId}`}/revisions/${number}`}
        replace
      />
    );
  }
  if (kind === 'quality' && parentId && (!qcId || parentId !== id)) {
    return (
      <Navigate to={`${qualityCheckHref(parentId, templateId)}/revisions/${number}`} replace />
    );
  }
  if (kind === 'final' && qcId) {
    return <Navigate to={`/templates/${qcId}/revisions/${number}`} replace />;
  }

  const badges = (
    <>
      <Badge tone={latest === number ? 'ok' : 'neutral'}>Rev {number}</Badge>
      {latest === number && <Badge tone="ok">Latest</Badge>}
      {latest !== undefined && latest !== null && latest > number && (
        <Badge>Rev {latest} is the latest</Badge>
      )}
    </>
  );
  const description = `Revision ${number}, read-only: a published revision never changes.`;

  if (kind === 'assembly') {
    const model = modelName(settings.data?.machineModels, revision.data.modelCode);
    return (
      <PublishedTemplateView
        template={revision.data}
        top={
          <BackLink
            to={assemblyHref(templateId)}
            label={canWrite ? 'Back to the editor' : 'Back to the instruction'}
          />
        }
        title={revision.data.name || 'Untitled assembly instruction'}
        description={`${model} · ${description}`}
        badges={badges}
        printHref={templatePrintHref(templateId, number)}
      />
    );
  }
  if (kind === 'quality' && parentId) {
    const machine = templates.data?.find((template) => template.id === parentId);
    const machineName = modelName(
      settings.data?.machineModels,
      machine?.modelCode ?? revision.data.modelCode,
    );
    return (
      <PublishedTemplateView
        template={revision.data}
        top={
          <Breadcrumbs
            items={[
              { to: '/templates', label: 'Templates' },
              { to: templateOverviewHref(parentId), label: machineName },
              { to: qualityChecksHref(parentId), label: 'Quality checks' },
              {
                to: qualityCheckHref(parentId, templateId),
                label: summary?.name || revision.data.name || 'Untitled quality check',
              },
            ]}
          />
        }
        title={revision.data.name || 'Untitled quality check'}
        description={description}
        badges={badges}
        printHref={templatePrintHref(templateId, number)}
      />
    );
  }
  // A final inspection's revision, under its machine template: the way back as a quality check's.
  const title = finalInspectionTitle(summary?.name ?? revision.data.name);
  return (
    <PublishedTemplateView
      template={revision.data}
      top={
        <Breadcrumbs
          items={[
            { to: '/templates', label: 'Templates' },
            {
              to: templateOverviewHref(id),
              label: modelName(
                settings.data?.machineModels,
                summary?.modelCode ?? revision.data.modelCode,
              ),
            },
            { to: templateFinalHref(id), label: 'Final inspection' },
            { to: finalInspectionHref(id), label: title },
          ]}
        />
      }
      title={title}
      description={description}
      badges={badges}
      printHref={templatePrintHref(id, number)}
    />
  );
}
