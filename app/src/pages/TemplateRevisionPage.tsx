import { finalInspectionTitle, hasRole } from '@modig/shared';
import { Navigate, useParams } from 'react-router';
import { BackLink } from '../components/BackLink';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { LoadError, PageLoading } from '../components/PageStates';
import { templatePrintHref } from '../features/print/links';
import { Badge } from '../features/templates/Badge';
import { underItsTemplate } from '../features/templates/finalInspection';
import { PublishedTemplateView } from '../features/templates/PublishedTemplateView';
import {
  assemblyHref,
  finalInspectionHref,
  finalInspectionsHref,
  parseRevision,
  qualityCheckHref,
  qualityChecksHref,
  templateLookupHref,
  templateOverviewHref,
  useTemplateRevision,
  useTemplates,
  documentModelLabel,
} from '../features/templates/queries';
import { TemplateNotFound } from '../features/templates/TemplateNotFound';
import { errorMessage, isMissing } from '../lib/api';
import { useCurrentUser } from '../lib/useMe';
import { holderName, useSettings } from '../lib/useSettings';

/**
 * One published revision, read-only (from the revision history): a final inspection's at
 * /templates/:id/final-inspections/:fiId/revisions/:revision, a quality check's at
 * /templates/:id/quality-checks/:qcId/revisions/:revision and an assembly instruction's at
 * /assembly/:id/revisions/:revision. /templates/:id/revisions/:revision, the address a final
 * inspection's revision had when it and its machine template were one, leads to where it is now.
 */
export function TemplateRevisionPage({ assembly = false }: { assembly?: boolean }) {
  const { id = '', qcId, fiId, revision: param = '' } = useParams();
  const templateId = qcId ?? fiId ?? id;
  const canWrite = hasRole(useCurrentUser().roles, 'contributor');
  const number = parseRevision(param);
  const revision = useTemplateRevision(templateId, number);
  const templates = useTemplates();
  const settings = useSettings();
  // Says whether this is the latest revision, and which machine template the document is under
  // now (a revision records the one it had when it was published, or none).
  const summary = templates.data?.find((template) => template.id === templateId);
  const latest = summary?.publishedRevision;

  if (number === null) return <TemplateNotFound what="revision" />;
  if (revision.isPending || (templates.isPending && !assembly)) {
    return <PageLoading label="Loading the revision…" />;
  }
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

  const { kind } = revision.data;
  const parentId = summary?.parentId ?? revision.data.parentId;
  // Each kind at its own address.
  if ((kind === 'assembly') !== assembly) {
    return (
      <Navigate
        to={`${kind === 'assembly' ? assemblyHref(templateId) : templateLookupHref(templateId)}/revisions/${number}`}
        replace
      />
    );
  }
  if (kind === 'quality' && parentId && (!qcId || parentId !== id)) {
    return (
      <Navigate to={`${qualityCheckHref(parentId, templateId)}/revisions/${number}`} replace />
    );
  }
  if (kind === 'final' && parentId && (!fiId || parentId !== id)) {
    return (
      <Navigate to={`${finalInspectionHref(parentId, templateId)}/revisions/${number}`} replace />
    );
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
    const model = documentModelLabel(
      templates.data ?? [],
      settings.data?.machineModels,
      revision.data,
    );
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
  const machine = templates.data?.find((template) => template.id === parentId);
  const machineName = machine
    ? holderName(settings.data?.machineModels, machine)
    : documentModelLabel(
        templates.data ?? [],
        settings.data?.machineModels,
        summary ?? revision.data,
      );
  if (kind === 'quality') {
    return (
      <PublishedTemplateView
        template={revision.data}
        top={
          parentId ? (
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
          ) : (
            <BackLink to="/templates" label="Templates" />
          )
        }
        title={revision.data.name || 'Untitled quality check'}
        description={description}
        badges={badges}
        printHref={templatePrintHref(templateId, number)}
      />
    );
  }
  // A final inspection's revision, under its machine template: the way back as a quality check's.
  const title = finalInspectionTitle(revision.data.name);
  return (
    <PublishedTemplateView
      // For its machine template's model and with its picture, as they are now.
      template={machine ? underItsTemplate(revision.data, machine) : revision.data}
      top={
        parentId ? (
          <Breadcrumbs
            items={[
              { to: '/templates', label: 'Templates' },
              { to: templateOverviewHref(parentId), label: machineName },
              { to: finalInspectionsHref(parentId), label: 'Final inspections' },
              {
                to: finalInspectionHref(parentId, templateId),
                label: finalInspectionTitle(summary?.name ?? revision.data.name),
              },
            ]}
          />
        ) : (
          <BackLink to="/templates" label="Templates" />
        )
      }
      title={title}
      description={description}
      badges={badges}
      printHref={templatePrintHref(templateId, number)}
    />
  );
}
