import { APP_NAME, hasRole, isGeneral } from '@modig/shared';
import { FileUp, Plus, Wrench } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { Button } from '../components/Button';
import { Callout } from '../components/Callout';
import { EmptyState } from '../components/EmptyState';
import { LoadError, PageLoading } from '../components/PageStates';
import { CreateAssemblyDialog } from '../features/assembly/CreateAssemblyDialog';
import { ImportAssemblyDialog } from '../features/assembly/ImportAssemblyDialog';
import { InstructionRow } from '../features/assembly/InstructionRow';
import type { AssemblyMachine } from '../features/assembly/models';
import { readAssemblyFiles, type PickedFile } from '../features/assembly/transfer';
import type { TemplatesPageState } from '../features/templates/listView';
import { DocumentList, NewDocumentRow } from '../features/templates/DocumentList';
import { MachineHeader } from '../features/templates/MachineHeader';
import {
  assemblyEditorHref,
  assemblyHref,
  assemblyInstructionsOf,
  templateAssemblyHref,
  templateHref,
  useTemplates,
} from '../features/templates/queries';
import { TabIntro } from '../features/templates/TabIntro';
import { TemplateNotFound } from '../features/templates/TemplateNotFound';
import { errorMessage } from '../lib/api';
import { useCurrentUser } from '../lib/useMe';
import { modelName, useSettings } from '../lib/useSettings';

/**
 * /templates/:id/assembly — a machine template's Assembly tab: the model's assembly instructions
 * (a general card's: its own).
 * Contributors and admins write them here (New instruction, Import JSON, one file or many) and open one to edit
 * it; everyone else sees the published ones, which open to be read.
 */
export function TemplateAssemblyPage() {
  const { id = '' } = useParams();
  const canWrite = hasRole(useCurrentUser().roles, 'contributor');
  const templates = useTemplates();
  const settings = useSettings();
  const location = useLocation();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [picked, setPicked] = useState<PickedFile[] | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const deleted = (location.state as TemplatesPageState | null)?.deleted;
  const template = templates.data?.find((entry) => entry.id === id);
  const instructions =
    template?.kind === 'machine'
      ? assemblyInstructionsOf(templates.data ?? [], template).filter(
          (instruction) => canWrite || instruction.publishedRevision !== null,
        )
      : [];

  if (templates.isPending) return <PageLoading label="Loading the assembly instructions…" />;
  if (templates.isError) {
    return (
      <LoadError
        title="We couldn't load the assembly instructions"
        message={errorMessage(templates.error)}
        onRetry={() => void templates.refetch()}
        retrying={templates.isFetching}
      />
    );
  }
  if (!template) return <TemplateNotFound />;
  // A final inspection's id, from when it and its machine template were one: that template's tab.
  if (template.kind === 'final' && template.parentId) {
    return <Navigate to={templateAssemblyHref(template.parentId)} replace />;
  }
  // A quality check's or an instruction's id: its own page.
  if (template.kind !== 'machine') return <Navigate to={templateHref(template)} replace />;
  const general = isGeneral(template);
  const machine: AssemblyMachine = {
    templateId: id,
    modelCode: template.modelCode,
    modelName: general
      ? template.name.trim() || 'Untitled'
      : modelName(settings.data?.machineModels, template.modelCode),
  };

  async function pickFiles(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const files = [...(input.files ?? [])];
    // Cleared, so choosing the same files again (after fixing one) is a change too.
    input.value = '';
    if (files.length > 0) setPicked(await readAssemblyFiles(files));
  }

  const newButton = (
    <Button onClick={() => setCreating(true)}>
      <Plus size={16} aria-hidden="true" />
      New instruction
    </Button>
  );
  return (
    <>
      <title>{`Assembly – ${machine.modelName} · ${APP_NAME}`}</title>
      <MachineHeader
        templateId={id}
        modelCode={template.modelCode}
        name={template.name}
        coverImageId={template.coverImageId}
        tab="assembly"
      />
      <TabIntro
        actions={
          canWrite && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                multiple
                hidden
                onChange={(event) => void pickFiles(event)}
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
        {general
          ? `The ${machine.modelName} work, as tasks of steps, published in revisions. Published instructions are read under Assembly in the sidebar, and can be bound to any machine.`
          : `How a ${machine.modelName} is built, as tasks of steps, published in revisions. Published instructions are read under Assembly in the sidebar, and can be bound to a machine.`}
      </TabIntro>

      {deleted !== undefined && (
        <div className="mt-6">
          <Callout
            tone="success"
            role="status"
            // Out of the history entry too, so a reload doesn't bring it back.
            onDismiss={() => void navigate('.', { replace: true, state: null })}
          >
            <strong className="font-semibold">
              “{deleted || 'Untitled assembly instruction'}” was deleted.
            </strong>
          </Callout>
        </div>
      )}

      <div className="mt-6">
        {instructions.length === 0 ? (
          <EmptyState
            icon={Wrench}
            title="No assembly instructions yet"
            hint={
              canWrite
                ? 'Write the first one, or import instructions from JSON files: several can be chosen at once.'
                : 'They will be listed here once they are published.'
            }
            action={canWrite ? newButton : undefined}
          />
        ) : (
          <DocumentList>
            {instructions.map((instruction) => (
              <InstructionRow
                key={instruction.id}
                instruction={instruction}
                canWrite={canWrite}
                // Those who write open it to edit; everyone else to read.
                href={
                  canWrite ? assemblyEditorHref(id, instruction.id) : assemblyHref(instruction.id)
                }
              />
            ))}
            {canWrite && (
              <NewDocumentRow label="New instruction" onClick={() => setCreating(true)} />
            )}
          </DocumentList>
        )}
      </div>

      {creating && <CreateAssemblyDialog machine={machine} onClose={() => setCreating(false)} />}
      {picked && (
        <ImportAssemblyDialog picked={picked} machine={machine} onClose={() => setPicked(null)} />
      )}
    </>
  );
}
