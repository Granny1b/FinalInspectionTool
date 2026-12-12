import { APP_NAME, finalInspectionTitle, type TemplateExport } from '@modig/shared';
import { ClipboardCheck, FileUp, Plus } from 'lucide-react';
import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { Button } from '../components/Button';
import { Callout } from '../components/Callout';
import { EmptyState } from '../components/EmptyState';
import { LoadError, PageLoading } from '../components/PageStates';
import { CreateFinalInspectionDialog } from '../features/finalInspections/CreateFinalInspectionDialog';
import { ImportFinalInspectionDialog } from '../features/finalInspections/ImportFinalInspectionDialog';
import { DocumentList, DocumentRow, NewDocumentRow } from '../features/templates/DocumentList';
import type { TemplatesPageState } from '../features/templates/listView';
import { MachineHeader } from '../features/templates/MachineHeader';
import {
  finalInspectionHref,
  finalInspectionsHref,
  finalInspectionsOf,
  machineTemplateFor,
  templateHref,
  templateOverviewHref,
  useTemplates,
} from '../features/templates/queries';
import { TabIntro } from '../features/templates/TabIntro';
import { TemplateNotFound } from '../features/templates/TemplateNotFound';
import { readTemplateFile, TemplateFileError } from '../features/templates/transfer';
import { errorMessage } from '../lib/api';
import { formatDate } from '../lib/format';
import { useAccess } from '../lib/useMe';
import { usePersonName } from '../lib/usePeople';
import { modelName, useSettings } from '../lib/useSettings';

/** /templates/:id/final-inspection — the tab's address when a machine template had only one. */
export function OldFinalTabRedirect() {
  const { id = '' } = useParams();
  return <Navigate to={finalInspectionsHref(id)} replace />;
}

/**
 * /templates/:id/final-inspections — a machine template's Final inspections tab, as its Assembly
 * and Quality checks tabs: the final inspections kept under it as a list, and for those who write
 * them New final inspection and Import JSON. A machine template has as many as its model needs
 * (one for most; a start-up inspection beside the mechanical one for some), and needs none to
 * exist.
 */
export function TemplateFinalPage() {
  const { id = '' } = useParams();
  const { canWrite } = useAccess();
  const templates = useTemplates();
  const settings = useSettings();
  const personName = usePersonName();
  const location = useLocation();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState<{ file: TemplateExport; fileName: string } | null>(
    null,
  );
  const [fileError, setFileError] = useState<string | null>(null);
  const deleted = (location.state as TemplatesPageState | null)?.deleted;
  const inspections = useMemo(
    () => (templates.data ? finalInspectionsOf(templates.data, id) : []),
    [templates.data, id],
  );
  const taken = useMemo(() => inspections.map(({ name }) => ({ name })), [inspections]);

  if (templates.isPending) return <PageLoading label="Loading the final inspections…" />;
  if (templates.isError) {
    return (
      <LoadError
        title="We couldn't load the final inspections"
        message={errorMessage(templates.error)}
        onRetry={() => void templates.refetch()}
        retrying={templates.isFetching}
      />
    );
  }
  const found = machineTemplateFor(templates.data, id);
  if (!found) {
    // A quality check's or an instruction's id: its own page.
    const other = templates.data.find((entry) => entry.id === id);
    return other ? <Navigate to={templateHref(other)} replace /> : <TemplateNotFound />;
  }
  // A final inspection's id, from when it and its machine template were one.
  if (found.redirected) return <Navigate to={finalInspectionsHref(found.template.id)} replace />;
  const template = found.template;
  // A general card has no final inspections.
  const { modelCode } = template;
  if (modelCode === undefined) return <Navigate to={templateOverviewHref(template.id)} replace />;
  const machineName = modelName(settings.data?.machineModels, modelCode);

  async function pickFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const picked = input.files?.[0];
    // Cleared, so choosing the same file again (after fixing it) is a change too.
    input.value = '';
    if (!picked) return;
    setFileError(null);
    try {
      setImporting({ file: await readTemplateFile(picked), fileName: picked.name });
    } catch (error) {
      const reason =
        error instanceof TemplateFileError ? error.message : 'The file could not be read.';
      setFileError(`“${picked.name}” can’t be imported. ${reason}`);
    }
  }

  const newButton = (
    <Button onClick={() => setCreating(true)}>
      <Plus size={16} aria-hidden="true" />
      New final inspection
    </Button>
  );
  return (
    <>
      <title>{`Final inspections – ${machineName} · ${APP_NAME}`}</title>
      <MachineHeader
        templateId={id}
        modelCode={modelCode}
        name={template.name}
        coverImageId={template.coverImageId}
        tab="final"
      />
      <TabIntro
        actions={
          canWrite && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                hidden
                onChange={(event) => void pickFile(event)}
              />
              <Button variant="secondary" onClick={() => fileInputRef.current?.click()}>
                <FileUp size={16} aria-hidden="true" />
                Import JSON
              </Button>
              {newButton}
            </>
          )
        }
      >
        The checklists a finished {machineName} is inspected against before delivery. Each one is
        published in revisions; a machine gets its own copy of the latest.
      </TabIntro>

      {(deleted !== undefined || fileError) && (
        <div className="mt-6 space-y-3">
          {deleted !== undefined && (
            <Callout
              tone="success"
              role="status"
              // Out of the history entry too, so a reload doesn't bring it back.
              onDismiss={() => void navigate('.', { replace: true, state: null })}
            >
              <strong className="font-semibold">
                “{finalInspectionTitle(deleted)}” was deleted.
              </strong>
            </Callout>
          )}
          {fileError && (
            <Callout tone="error" role="alert" onDismiss={() => setFileError(null)}>
              {fileError}
            </Callout>
          )}
        </div>
      )}

      <div className="mt-6">
        {inspections.length === 0 ? (
          <EmptyState
            icon={ClipboardCheck}
            title="No final inspections yet"
            hint={
              canWrite
                ? 'One is written when the model needs it: the template works without. Start a new one, or import one exported as JSON.'
                : 'They will be listed here once they are written.'
            }
            action={canWrite ? newButton : undefined}
          />
        ) : (
          <DocumentList>
            {inspections.map((inspection) => {
              const sections = inspection.sectionTitles ?? [];
              return (
                <DocumentRow
                  key={inspection.id}
                  href={finalInspectionHref(id, inspection.id)}
                  title={finalInspectionTitle(inspection.name)}
                  publishedRevision={inspection.publishedRevision}
                  unpublishedChanges={canWrite && inspection.hasUnpublishedChanges}
                  parts={{
                    label: 'Sections',
                    titles: sections,
                    untitled: 'Untitled section',
                    empty: 'No sections yet.',
                  }}
                  stats={[
                    { label: 'Sections', value: String(sections.length) },
                    { label: 'Rows', value: String(inspection.itemCount) },
                    {
                      label: 'Last edited',
                      value: formatDate(inspection.updatedAt),
                      title: personName(inspection.updatedBy),
                    },
                  ]}
                />
              );
            })}
            {canWrite && (
              <NewDocumentRow label="New final inspection" onClick={() => setCreating(true)} />
            )}
          </DocumentList>
        )}
      </div>

      {creating && (
        <CreateFinalInspectionDialog
          parentId={id}
          machineName={machineName}
          // A machine template's first one is, for most models, its only one: called after it.
          suggestedName={inspections.length === 0 ? template.name : ''}
          taken={taken}
          onClose={() => setCreating(false)}
        />
      )}
      {importing && (
        <ImportFinalInspectionDialog
          file={importing.file}
          fileName={importing.fileName}
          parentId={id}
          modelCode={modelCode}
          machineName={machineName}
          taken={taken}
          onClose={() => setImporting(null)}
        />
      )}
    </>
  );
}
