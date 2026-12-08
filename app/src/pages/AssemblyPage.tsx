import { hasRole } from '@modig/shared';
import { LayoutTemplate, Wrench } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ButtonLink } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { PageHeader } from '../components/PageHeader';
import { LoadError, PageLoading } from '../components/PageStates';
import {
  InstructionMachineCards,
  InstructionMachineList,
} from '../features/assembly/InstructionMachines';
import { instructionMachines } from '../features/assembly/machines';
import {
  loadTemplateView,
  saveTemplateView,
  type TemplateView,
} from '../features/templates/listView';
import { useTemplates } from '../features/templates/queries';
import { ViewSwitch } from '../features/templates/ViewSwitch';
import { errorMessage } from '../lib/api';
import { useCurrentUser } from '../lib/useMe';
import { useSettings } from '../lib/useSettings';

/**
 * /assembly — the machines that have assembly instructions to read, laid out as the Templates
 * page: a list, or cards with the machines' pictures (the same choice, remembered). A machine
 * opens its instructions (`/assembly/models/:modelCode`). They are written under each model's
 * machine template (Templates → the model → Assembly), where those who write them go from here.
 */
export function AssemblyPage() {
  const canWrite = hasRole(useCurrentUser().roles, 'contributor');
  const templates = useTemplates();
  const settings = useSettings();
  const models = settings.data?.machineModels;
  const [view, setView] = useState<TemplateView>(loadTemplateView);
  const machines = useMemo(
    () => instructionMachines(templates.data ?? [], models),
    [templates.data, models],
  );

  const toTemplates = canWrite && (
    <ButtonLink to="/templates" variant="secondary">
      <LayoutTemplate size={16} aria-hidden="true" />
      Write or edit in Templates
    </ButtonLink>
  );
  return (
    <>
      <PageHeader
        title="Assembly instructions"
        description="How each machine is built, task by task: what to do, with which bolts and parts, and how it should look. Pick a machine to see its instructions."
        actions={
          machines.length > 0 ? (
            <>
              <ViewSwitch
                label="Show machines as"
                view={view}
                onChange={(next) => {
                  setView(next);
                  saveTemplateView(next);
                }}
              />
              {toTemplates}
            </>
          ) : (
            toTemplates || undefined
          )
        }
      />
      {templates.isPending ? (
        <PageLoading label="Loading the assembly instructions…" header={false} />
      ) : templates.isError ? (
        <LoadError
          title="We couldn't load the assembly instructions"
          message={errorMessage(templates.error)}
          onRetry={() => void templates.refetch()}
          retrying={templates.isFetching}
        />
      ) : machines.length === 0 ? (
        <EmptyState
          icon={Wrench}
          title="No assembly instructions published yet"
          hint={
            canWrite
              ? 'They are written under a machine’s template (the button above): Templates, the machine model, then its Assembly tab. Machines with published instructions are listed here.'
              : 'Machines will be listed here once their instructions are published.'
          }
        />
      ) : view === 'cards' ? (
        <InstructionMachineCards machines={machines} />
      ) : (
        <InstructionMachineList machines={machines} />
      )}
    </>
  );
}
