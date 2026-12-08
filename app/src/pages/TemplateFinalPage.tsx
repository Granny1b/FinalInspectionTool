import { APP_NAME, finalInspectionTitle, hasRole } from '@modig/shared';
import { ClipboardCheck, Plus, Printer } from 'lucide-react';
import { Navigate, useParams } from 'react-router';
import { ButtonLink } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { LoadError, PageLoading } from '../components/PageStates';
import { templatePrintHref } from '../features/print/links';
import { DocumentCard, DocumentCards } from '../features/templates/DocumentCard';
import { hasFinalInspection } from '../features/templates/finalInspection';
import { MachineHeader } from '../features/templates/MachineHeader';
import { finalInspectionHref, templateHref, useTemplates } from '../features/templates/queries';
import { TabIntro } from '../features/templates/TabIntro';
import { TemplateNotFound } from '../features/templates/TemplateNotFound';
import { errorMessage } from '../lib/api';
import { formatDate } from '../lib/format';
import { useCurrentUser } from '../lib/useMe';
import { usePersonName } from '../lib/usePeople';
import { modelName, useSettings } from '../lib/useSettings';

/**
 * /templates/:id/final-inspection — a machine template's Final inspection tab, laid out as its
 * Assembly and Quality checks tabs: what the tab holds, then the final inspection as a card that
 * opens it. A model has one final inspection at most, and none until someone who writes starts its
 * checklist: a machine template needs none to exist.
 */
export function TemplateFinalPage() {
  const { id = '' } = useParams();
  const canWrite = hasRole(useCurrentUser().roles, 'contributor');
  const templates = useTemplates();
  const settings = useSettings();
  const personName = usePersonName();
  const template = templates.data?.find((entry) => entry.id === id);

  if (templates.isPending) return <PageLoading label="Loading the final inspection…" />;
  if (templates.isError) {
    return (
      <LoadError
        title="We couldn't load the final inspection"
        message={errorMessage(templates.error)}
        onRetry={() => void templates.refetch()}
        retrying={templates.isFetching}
      />
    );
  }
  if (!template) return <TemplateNotFound />;
  // A quality check's or an instruction's id: its own page.
  if (template.kind !== 'final') return <Navigate to={templateHref(template)} replace />;
  const machineName = modelName(settings.data?.machineModels, template.modelCode);
  const sections = template.sectionTitles ?? [];
  // Inspectors work from what is published; a draft is the business of those who write.
  const shown = canWrite ? hasFinalInspection(template) : template.publishedRevision !== null;

  return (
    <>
      <title>{`Final inspection – ${machineName} · ${APP_NAME}`}</title>
      <MachineHeader
        templateId={id}
        modelCode={template.modelCode}
        coverImageId={template.coverImageId}
        tab="final"
      />
      <TabIntro
        actions={
          shown && (
            <ButtonLink variant="secondary" to={templatePrintHref(id)}>
              <Printer size={16} aria-hidden="true" />
              Print preview
            </ButtonLink>
          )
        }
      >
        The checklist a finished {machineName} is inspected against before delivery, published in
        revisions. A machine gets its own copy of the latest one.
      </TabIntro>

      <div className="mt-6">
        {shown ? (
          <DocumentCards>
            <DocumentCard
              href={finalInspectionHref(id)}
              title={finalInspectionTitle(template.name)}
              publishedRevision={template.publishedRevision}
              unpublishedChanges={canWrite && template.hasUnpublishedChanges}
              parts={{
                label: 'Sections',
                titles: sections,
                untitled: 'Untitled section',
                empty: 'No sections yet.',
              }}
              stats={[
                { label: 'Sections', value: String(sections.length) },
                { label: 'Rows', value: String(template.itemCount) },
                {
                  label: 'Last edited',
                  value: formatDate(template.updatedAt),
                  title: personName(template.updatedBy),
                },
              ]}
            />
          </DocumentCards>
        ) : (
          <EmptyState
            icon={ClipboardCheck}
            title="No final inspection yet"
            hint={
              canWrite
                ? 'It is written when the model needs one: the template works without it. Start with its first section.'
                : 'It will be shown here once it is published.'
            }
            action={
              canWrite ? (
                <ButtonLink to={finalInspectionHref(id)}>
                  <Plus size={16} aria-hidden="true" />
                  Start the checklist
                </ButtonLink>
              ) : undefined
            }
          />
        )}
      </div>
    </>
  );
}
