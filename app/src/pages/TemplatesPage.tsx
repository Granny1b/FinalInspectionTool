import { GENERAL_LABEL, type TemplateExport, type TemplateSummary } from '@modig/shared';
import clsx from 'clsx';
import { FileUp, LayoutTemplate, Plus } from 'lucide-react';
import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Button } from '../components/Button';
import { Callout } from '../components/Callout';
import { EmptyState } from '../components/EmptyState';
import { PageHeader } from '../components/PageHeader';
import { LoadError, PageLoading } from '../components/PageStates';
import { CreateTemplateDialog } from '../features/templates/CreateTemplateDialog';
import { ImportTemplateDialog } from '../features/templates/ImportTemplateDialog';
import {
  loadTemplateView,
  saveTemplateView,
  type TemplatesPageState,
  type TemplateView,
} from '../features/templates/listView';
import { defaultTemplateName, type ModelContext } from '../features/templates/modelChoice';
import {
  assemblyInstructions,
  generalCards,
  machineTemplates,
  machineTemplateOf,
  modelTemplates,
  templateOverviewHref,
  useCreateTemplate,
  useTemplates,
} from '../features/templates/queries';
import {
  finalInspectionsByMachine,
  instructionsByMachine,
  qualityChecksByMachine,
} from '../features/templates/qualityCheckList';
import { TemplateCards } from '../features/templates/TemplateCards';
import { TemplateList } from '../features/templates/TemplateList';
import { readTemplateFile, TemplateFileError } from '../features/templates/transfer';
import { ViewSwitch } from '../features/templates/ViewSwitch';
import { errorMessage } from '../lib/api';
import { useAccess } from '../lib/useMe';
import { useSettings } from '../lib/useSettings';

export function TemplatesPage() {
  const { isAdmin } = useAccess();
  const templates = useTemplates();
  const settings = useSettings();
  const location = useLocation();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [view, setView] = useState<TemplateView>(loadTemplateView);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState<{ file: TemplateExport; fileName: string } | null>(
    null,
  );
  const [fileError, setFileError] = useState<string | null>(null);
  const pageState = location.state as TemplatesPageState | null;
  const deleted = pageState?.deleted;
  const deletedChecks = pageState?.qualityChecks ?? 0;
  const deletedFinals = pageState?.finalInspections ?? 0;
  const deletedInstructions = pageState?.instructions ?? 0;

  // The machine templates and general cards; what is kept under each is listed with it.
  const finals = useMemo(
    () => (templates.data ? machineTemplates(templates.data) : undefined),
    [templates.data],
  );
  const machinesOnly = useMemo(() => modelTemplates(templates.data ?? []), [templates.data]);
  const cards = useMemo(() => generalCards(templates.data ?? []), [templates.data]);
  const finalInspections = useMemo(
    () => finalInspectionsByMachine(templates.data ?? []),
    [templates.data],
  );
  const qualityChecks = useMemo(
    () => qualityChecksByMachine(templates.data ?? []),
    [templates.data],
  );
  const instructions = useMemo(() => instructionsByMachine(templates.data ?? []), [templates.data]);
  const models = settings.data?.machineModels;
  // Assembly instructions whose model has no machine template yet (written before instructions
  // were kept under one): admins set one up for the model, and the instructions are under it.
  const orphans = useMemo(
    () =>
      assemblyInstructions(templates.data ?? []).filter(
        (instruction) =>
          instruction.modelCode !== undefined &&
          !machineTemplateOf(templates.data ?? [], instruction.modelCode),
      ),
    [templates.data],
  );
  // Needs the models and the existing templates to offer only models without one.
  const modelContext = useMemo<ModelContext | null>(
    () =>
      models && finals
        ? {
            models,
            free: models.filter(
              (model) => !finals.some((template) => template.modelCode === model.code),
            ),
            // General cards take no model.
            templates: finals,
          }
        : null,
    [models, finals],
  );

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

  // One group, so on a narrow screen the two buttons wrap together below the view switch
  // rather than one by one.
  const adminActions = isAdmin && (
    <div className="flex flex-wrap gap-2">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(event) => void pickFile(event)}
      />
      <Button
        variant="secondary"
        onClick={() => fileInputRef.current?.click()}
        disabled={!modelContext}
      >
        <FileUp size={16} aria-hidden="true" />
        Import JSON
      </Button>
      <Button onClick={() => setCreating(true)} disabled={!modelContext}>
        <Plus size={16} aria-hidden="true" />
        New template
      </Button>
    </div>
  );

  return (
    <>
      <PageHeader
        title="Templates"
        description="One machine template per model: its name and picture, and under it its assembly instructions, quality checks and final inspections. General cards hold what is no model’s own."
        actions={
          finals?.length ? (
            <>
              <ViewSwitch
                view={view}
                onChange={(next) => {
                  setView(next);
                  saveTemplateView(next);
                }}
              />
              {adminActions}
            </>
          ) : undefined
        }
      />
      {(deleted !== undefined || fileError) && (
        <div className="mb-6 space-y-3">
          {deleted !== undefined && (
            <Callout
              tone="success"
              role="status"
              // Out of the history entry too, so a reload doesn't bring it back.
              onDismiss={() => void navigate('.', { replace: true, state: null })}
            >
              <strong className="font-semibold">
                “{deleted || 'Untitled template'}” was deleted.
              </strong>{' '}
              Machines and inspections made from it are kept.
              {deletedFinals > 0 &&
                (deletedFinals === 1
                  ? ' Its final inspection was deleted too.'
                  : ` Its ${deletedFinals} final inspections were deleted too.`)}
              {deletedChecks > 0 &&
                (deletedChecks === 1
                  ? ' Its quality check was deleted too.'
                  : ` Its ${deletedChecks} quality checks were deleted too.`)}
              {deletedInstructions > 0 &&
                (deletedInstructions === 1
                  ? ' Its assembly instruction was deleted too.'
                  : ` Its ${deletedInstructions} assembly instructions were deleted too.`)}
            </Callout>
          )}
          {fileError && (
            <Callout tone="error" role="alert" onDismiss={() => setFileError(null)}>
              {fileError}
            </Callout>
          )}
        </div>
      )}
      {templates.isPending ? (
        <PageLoading label="Loading templates…" header={false} />
      ) : templates.isError ? (
        <LoadError
          title="We couldn't load the templates"
          message={errorMessage(templates.error)}
          onRetry={() => void templates.refetch()}
          retrying={templates.isFetching}
        />
      ) : !finals || finals.length === 0 ? (
        <EmptyState
          icon={LayoutTemplate}
          title="No templates yet"
          hint={
            isAdmin
              ? 'Create the template of a machine model: its assembly instructions, quality checks and final inspections are then written under it, in any order. Or import a template exported as JSON.'
              : 'Admins set up a template for each machine model. They will be listed here.'
          }
          action={adminActions || undefined}
        />
      ) : (
        [
          { key: 'machines', title: null, list: machinesOnly, general: false },
          { key: 'general', title: GENERAL_LABEL, list: cards, general: true },
        ]
          .filter(({ list }) => list.length > 0)
          .map(({ key, title, list, general }) => (
            <section
              key={key}
              aria-labelledby={title ? `templates-${key}` : undefined}
              className={clsx(title && machinesOnly.length > 0 && 'mt-10')}
            >
              {title && (
                <h2 id={`templates-${key}`} className="mb-3 text-base font-semibold text-ink-900">
                  {title}
                </h2>
              )}
              {view === 'cards' ? (
                <TemplateCards
                  templates={list}
                  finalInspections={finalInspections}
                  qualityChecks={qualityChecks}
                  instructions={instructions}
                  models={models}
                  general={general}
                />
              ) : (
                <TemplateList
                  templates={list}
                  finalInspections={finalInspections}
                  qualityChecks={qualityChecks}
                  instructions={instructions}
                  models={models}
                  general={general}
                />
              )}
            </section>
          ))
      )}
      {isAdmin && modelContext && <ModelsToSetUp instructions={orphans} models={modelContext} />}
      {creating && modelContext && (
        <CreateTemplateDialog models={modelContext} onClose={() => setCreating(false)} />
      )}
      {importing && modelContext && (
        <ImportTemplateDialog
          file={importing.file}
          fileName={importing.fileName}
          models={modelContext}
          onClose={() => setImporting(null)}
        />
      )}
    </>
  );
}

/**
 * Machine models that have assembly instructions but no machine template: one click makes the
 * model's template (named after the model, to be filled in on its landing page), and its
 * instructions are then found, and edited, on its Assembly tab.
 */
function ModelsToSetUp({
  instructions,
  models,
}: {
  instructions: TemplateSummary[];
  models: ModelContext;
}) {
  const navigate = useNavigate();
  const create = useCreateTemplate();
  const codes = [
    ...new Set(
      instructions.flatMap(({ modelCode }) => (modelCode === undefined ? [] : [modelCode])),
    ),
  ];
  if (codes.length === 0) return null;
  return (
    <section aria-labelledby="models-to-set-up" className="mt-10">
      <h2 id="models-to-set-up" className="text-base font-semibold text-ink-900">
        Assembly instructions without a machine template
      </h2>
      <p className="mt-1 max-w-prose text-sm text-ink-500">
        These models have assembly instructions but no machine template yet. Set one up to edit the
        instructions under it; they stay readable under Assembly meanwhile.
      </p>
      <ul className="mt-3 space-y-2">
        {codes.map((code) => {
          const name = modelLabelOf(models, code);
          const count = instructions.filter((instruction) => instruction.modelCode === code).length;
          const busy =
            create.isPending &&
            create.variables !== undefined &&
            'modelCode' in create.variables &&
            create.variables.modelCode === code;
          return (
            <li
              key={code}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-ink-300 px-4 py-3"
            >
              <p className="min-w-0 text-sm text-ink-800">
                <span className="font-semibold text-ink-900">{name}</span>
                <span className="ml-2 text-ink-500">
                  {count === 1 ? '1 assembly instruction' : `${count} assembly instructions`}
                </span>
              </p>
              <Button
                variant="secondary"
                disabled={create.isPending}
                onClick={() =>
                  create.mutate(
                    { name: defaultTemplateName(name), modelCode: code },
                    {
                      onSuccess: (created) =>
                        navigate(templateOverviewHref(created.detail.draft.id)),
                    },
                  )
                }
              >
                <Plus size={16} aria-hidden="true" />
                {busy ? 'Setting up…' : 'Set up machine template'}
              </Button>
            </li>
          );
        })}
      </ul>
      {create.isError && (
        <p role="alert" className="mt-2 text-sm font-medium text-nok-fg">
          {errorMessage(create.error)}
        </p>
      )}
    </section>
  );
}

/** A model's name from the settings, or its code. */
function modelLabelOf(models: ModelContext, code: string): string {
  return models.models.find((model) => model.code === code)?.name ?? code;
}
