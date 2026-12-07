import { APP_NAME, formatMinutes, hasRole } from '@modig/shared';
import { ArrowLeft, Pencil, Wrench } from 'lucide-react';
import { useMemo } from 'react';
import { useParams } from 'react-router';
import { BackLink } from '../components/BackLink';
import { ButtonLink } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { LoadError, PageLoading } from '../components/PageStates';
import { InstructionCard } from '../features/assembly/InstructionCard';
import {
  instructionCountText,
  instructionMachine,
  instructionMachines,
  stepCountText,
} from '../features/assembly/machines';
import { DocumentCards } from '../features/templates/DocumentCard';
import { CoverThumbnail } from '../features/templates/MachineCards';
import {
  assemblyHref,
  machineTemplateOf,
  templateAssemblyHref,
  useTemplates,
} from '../features/templates/queries';
import { errorMessage } from '../lib/api';
import { useCurrentUser } from '../lib/useMe';
import { modelName, useSettings } from '../lib/useSettings';

/**
 * /assembly/models/:modelCode — one machine's assembly instructions to read: its published
 * instructions as cards, each opening to be read. Where the Instructions page's machines lead.
 * Admins go on to where they are written, on the Assembly tab of the model's machine template.
 */
export function AssemblyModelPage() {
  const { modelCode = '' } = useParams();
  const isAdmin = hasRole(useCurrentUser().roles, 'admin');
  const templates = useTemplates();
  const settings = useSettings();
  const models = settings.data?.machineModels;
  const machine = useMemo(
    () => instructionMachine(instructionMachines(templates.data ?? [], models), modelCode),
    [templates.data, models, modelCode],
  );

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
  const back = <BackLink to="/assembly" label="Assembly instructions" />;
  // Admins write them under the model's machine template, if it has one.
  const template = machine?.templateId ?? machineTemplateOf(templates.data, modelCode)?.id;
  const edit = isAdmin && (
    <ButtonLink to={template ? templateAssemblyHref(template) : '/templates'} variant="secondary">
      <Pencil size={16} aria-hidden="true" />
      {template ? 'Write or edit in Templates' : 'Set up its machine template to edit'}
    </ButtonLink>
  );
  if (!machine) {
    const name = modelName(models, modelCode);
    return (
      <>
        <title>{`Assembly – ${name} · ${APP_NAME}`}</title>
        {back}
        <div className="mt-6">
          <EmptyState
            icon={Wrench}
            title={`No assembly instructions for ${name}`}
            hint={
              isAdmin && template
                ? 'None is published for this machine yet. They are written, and published, on its template’s Assembly tab.'
                : 'None is published for this machine yet, or the link is wrong.'
            }
            action={
              (isAdmin && template && edit) || (
                <ButtonLink to="/assembly" variant="secondary">
                  <ArrowLeft size={16} aria-hidden="true" />
                  Back to assembly instructions
                </ButtonLink>
              )
            }
          />
        </div>
      </>
    );
  }

  const { instructions } = machine;
  return (
    <>
      <title>{`Assembly – ${machine.name} · ${APP_NAME}`}</title>
      {back}
      {/* Laid out as a machine template's header: its picture, its name, what the page holds. */}
      <div className="mt-3 mb-8 flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          {machine.coverImageId && <CoverThumbnail imageId={machine.coverImageId} />}
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight wrap-break-word text-ink-900">
              {machine.name}
            </h1>
            <p className="mt-0.5 text-sm text-ink-500 tabular-nums">
              {machine.modelName === machine.name ? '' : `${machine.modelName} · `}
              {instructionCountText(instructions.length)} · {stepCountText(machine.steps)}
              {machine.minutes > 0 && ` · ${formatMinutes(machine.minutes)}`}
            </p>
          </div>
        </div>
        {edit && <div className="flex flex-wrap items-center gap-2">{edit}</div>}
      </div>
      <DocumentCards>
        {instructions.map((instruction) => (
          <InstructionCard
            key={instruction.id}
            instruction={instruction}
            isAdmin={false}
            href={assemblyHref(instruction.id)}
          />
        ))}
      </DocumentCards>
    </>
  );
}
