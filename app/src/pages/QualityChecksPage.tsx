import { APP_NAME, compareQualityChecks, type QualityCheckExport } from '@modig/shared';
import { FileUp, Plus, ShieldCheck } from 'lucide-react';
import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { Button } from '../components/Button';
import { Callout } from '../components/Callout';
import { EmptyState } from '../components/EmptyState';
import { LoadError, PageLoading } from '../components/PageStates';
import { useQualityCheckOrder, useSaveQualityCheckOrder } from '../features/machines/queries';
import { CreateQualityCheckDialog } from '../features/qualityChecks/CreateQualityCheckDialog';
import { ImportQualityCheckDialog } from '../features/qualityChecks/ImportQualityCheckDialog';
import { QualityCheckList } from '../features/qualityChecks/QualityCheckList';
import { readQualityCheckFile } from '../features/qualityChecks/transfer';
import type { TemplatesPageState } from '../features/templates/listView';
import { MachineHeader } from '../features/templates/MachineHeader';
import {
  qualityChecksHref,
  qualityChecksOf,
  templateHref,
  useTemplates,
} from '../features/templates/queries';
import { TabIntro } from '../features/templates/TabIntro';
import { TemplateNotFound } from '../features/templates/TemplateNotFound';
import { TemplateFileError } from '../features/templates/transfer';
import { errorMessage, isConflict } from '../lib/api';
import { useAccess } from '../lib/useMe';
import { modelName, useSettings } from '../lib/useSettings';

/**
 * /templates/:id/quality-checks — a machine template's Quality checks tab: its quality checks as
 * a list, and for those who write them New quality check and Import JSON. Admins set their order.
 */
export function QualityChecksPage() {
  const { id = '' } = useParams();
  const { isAdmin, canWrite } = useAccess();
  const templates = useTemplates();
  const settings = useSettings();
  const location = useLocation();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState<{
    file: QualityCheckExport;
    fileName: string;
  } | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const deleted = (location.state as TemplatesPageState | null)?.deleted;

  const machine = templates.data?.find((template) => template.id === id);
  // In the order they are done on a machine, as admins drag them here.
  const order = useQualityCheckOrder(id);
  const saveOrder = useSaveQualityCheckOrder(id);
  const savedOrder = order.data?.order;
  const checks = useMemo(() => {
    const all = templates.data ? qualityChecksOf(templates.data, id) : [];
    const ids = savedOrder ?? [];
    return all
      .map((check) => {
        const position = ids.indexOf(check.id);
        const { position: _listed, ...rest } = check;
        return position < 0 ? rest : { ...rest, position };
      })
      .sort(compareQualityChecks);
  }, [templates.data, id, savedOrder]);
  const taken = useMemo(
    () => checks.map((check) => ({ name: check.quality?.name ?? '' })),
    [checks],
  );

  if (templates.isPending) return <PageLoading label="Loading the quality checks…" />;
  if (templates.isError) {
    return (
      <LoadError
        title="We couldn't load the quality checks"
        message={errorMessage(templates.error)}
        onRetry={() => void templates.refetch()}
        retrying={templates.isFetching}
      />
    );
  }
  if (!machine) return <TemplateNotFound />;
  // A quality check's id, or a final inspection's (from when it and its machine template were
  // one): the machine template's tab.
  if (machine.kind === 'quality' || machine.kind === 'final') {
    return machine.parentId ? (
      <Navigate to={qualityChecksHref(machine.parentId)} replace />
    ) : (
      <TemplateNotFound />
    );
  }
  if (machine.kind !== 'machine') return <Navigate to={templateHref(machine)} replace />;
  const machineName = modelName(settings.data?.machineModels, machine.modelCode);

  async function pickFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const picked = input.files?.[0];
    // Cleared, so choosing the same file again (after fixing it) is a change too.
    input.value = '';
    if (!picked) return;
    setFileError(null);
    try {
      setImporting({ file: await readQualityCheckFile(picked), fileName: picked.name });
    } catch (error) {
      const reason =
        error instanceof TemplateFileError ? error.message : 'The file could not be read.';
      setFileError(`“${picked.name}” can’t be imported. ${reason}`);
    }
  }

  const newButton = (
    <Button onClick={() => setCreating(true)}>
      <Plus size={16} aria-hidden="true" />
      New quality check
    </Button>
  );
  return (
    <>
      <title>{`Quality checks – ${machineName} · ${APP_NAME}`}</title>
      <MachineHeader
        templateId={id}
        modelCode={machine.modelCode}
        coverImageId={machine.coverImageId}
        tab="quality"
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
        In-process checks along the build, before the final inspection, in the order they are done.
        Each one is a checklist of its own, published in revisions.
        {isAdmin && checks.length > 1 && ' Drag a row by its handle to change the order.'}
      </TabIntro>

      {(deleted !== undefined || fileError || saveOrder.isError) && (
        <div className="mt-6 space-y-3">
          {saveOrder.isError && (
            <Callout
              tone="error"
              role="alert"
              onDismiss={() => saveOrder.reset()}
              actions={
                <Button
                  variant="secondary"
                  onClick={() => {
                    saveOrder.reset();
                    void order.refetch();
                    void templates.refetch();
                  }}
                >
                  Reload
                </Button>
              }
            >
              The new order was not saved.{' '}
              {isConflict(saveOrder.error)
                ? 'Someone else changed it meanwhile.'
                : errorMessage(saveOrder.error)}
            </Callout>
          )}
          {deleted !== undefined && (
            <Callout
              tone="success"
              role="status"
              // Out of the history entry too, so a reload doesn't bring it back.
              onDismiss={() => void navigate('.', { replace: true, state: null })}
            >
              <strong className="font-semibold">
                “{deleted || 'Untitled quality check'}” was deleted.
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
        {checks.length === 0 ? (
          <EmptyState
            icon={ShieldCheck}
            title="No quality checks yet"
            hint={
              canWrite
                ? 'Write the first one, such as Pre start up, or import one exported as JSON.'
                : 'They will be listed here once they are written.'
            }
            action={canWrite ? newButton : undefined}
          />
        ) : (
          <QualityCheckList
            checks={checks}
            canWrite={canWrite}
            onNew={() => setCreating(true)}
            onReorder={
              isAdmin && order.isSuccess && checks.length > 1
                ? (ids) => saveOrder.mutate({ order: ids, etag: order.data.etag })
                : undefined
            }
          />
        )}
      </div>

      {creating && (
        <CreateQualityCheckDialog
          parentId={id}
          machineName={machineName}
          taken={taken}
          onClose={() => setCreating(false)}
        />
      )}
      {importing && (
        <ImportQualityCheckDialog
          file={importing.file}
          fileName={importing.fileName}
          parentId={id}
          machineName={machineName}
          taken={taken}
          onClose={() => setImporting(null)}
        />
      )}
    </>
  );
}
