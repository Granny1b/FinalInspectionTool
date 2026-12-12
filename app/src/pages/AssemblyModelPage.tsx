import { APP_NAME, formatMinutes, hasRole } from '@modig/shared';
import clsx from 'clsx';
import { ArrowLeft, Pencil, Search, SearchX, Wrench } from 'lucide-react';
import { useMemo } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { BackLink } from '../components/BackLink';
import { Button, ButtonLink } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { INPUT } from '../components/Field';
import { LoadError, PageLoading } from '../components/PageStates';
import { InstructionList } from '../features/assembly/InstructionList';
import {
  findInstructions,
  matchCountText,
  searchWords,
} from '../features/assembly/instructionSearch';
import {
  instructionCard,
  instructionCountText,
  instructionMachine,
  instructionMachines,
  stepCountText,
} from '../features/assembly/machines';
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

/** The search, in the address: `?q=bed`. */
const QUERY = 'q';

/**
 * /assembly/models/:modelCode — one machine's assembly instructions to read: its published
 * instructions as a list, a row each, each opening to be read. Where the Instructions page's
 * machines lead. A machine may have thirty of them, so they are listed by name down one column
 * and searched by name and by task; the search is kept in the address (`?q=`), so coming back
 * from an instruction finds the list as it was left. Those who write them go on to where they are written, on
 * the Assembly tab of the model's machine template.
 *
 * /assembly/general/:cardId — the same for a general card ("CMM", "Pre-assembly"): its own
 * instructions, written on its Assembly tab.
 */
export function AssemblyModelPage() {
  const { modelCode = '', cardId } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const query = params.get(QUERY) ?? '';
  // Replaced, not pushed: Back leaves the page rather than undoing the search a letter at a time.
  const setQuery = (next: string) =>
    setParams(next ? { [QUERY]: next } : {}, { replace: true, flushSync: true });
  const canWrite = hasRole(useCurrentUser().roles, 'contributor');
  const templates = useTemplates();
  const settings = useSettings();
  const models = settings.data?.machineModels;
  const machine = useMemo(() => {
    const machines = instructionMachines(templates.data ?? [], models);
    return cardId ? instructionCard(machines, cardId) : instructionMachine(machines, modelCode);
  }, [templates.data, models, modelCode, cardId]);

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
  // They are written under the model's machine template, if it has one, or under the card.
  const card = cardId
    ? templates.data.find((template) => template.kind === 'machine' && template.id === cardId)
    : undefined;
  const template =
    machine?.templateId ?? (cardId ? card?.id : machineTemplateOf(templates.data, modelCode)?.id);
  const edit = canWrite && (
    <ButtonLink to={template ? templateAssemblyHref(template) : '/templates'} variant="secondary">
      <Pencil size={16} aria-hidden="true" />
      {template ? 'Write or edit in Templates' : 'Set up its machine template to edit'}
    </ButtonLink>
  );
  if (!machine) {
    const name = cardId ? card?.name.trim() || 'this card' : modelName(models, modelCode);
    return (
      <>
        <title>{`Assembly – ${name} · ${APP_NAME}`}</title>
        {back}
        <div className="mt-6">
          <EmptyState
            icon={Wrench}
            title={`No assembly instructions for ${name}`}
            hint={
              canWrite && template
                ? `None is published for this ${cardId ? 'card' : 'machine'} yet. They are written, and published, on its template’s Assembly tab.`
                : `None is published for this ${cardId ? 'card' : 'machine'} yet, or the link is wrong.`
            }
            action={
              (canWrite && template && edit) || (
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
  const words = searchWords(query);
  const searching = words.length > 0;
  const found = findInstructions(instructions, query);
  // With one left, Enter in the search box opens it.
  const only = searching && found.length === 1 ? found[0]!.instruction : undefined;
  return (
    <>
      <title>{`Assembly – ${machine.name} · ${APP_NAME}`}</title>
      {back}
      {/* Laid out as a machine template's header: its picture, its name, what the page holds. */}
      <div className="mt-3 mb-6 flex flex-wrap items-end justify-between gap-4">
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
      <div role="search" className="relative mb-3 max-w-xl">
        <Search
          size={16}
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-500"
        />
        <input
          type="search"
          aria-label="Search the instructions"
          placeholder="Search by instruction or task"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && only) void navigate(assemblyHref(only.id));
          }}
          className={clsx(INPUT, 'h-10 pl-9')}
        />
      </div>
      {/* Announced, so a screen reader hears what a search left. */}
      {searching && (
        <p role="status" className="mb-3 text-xs text-ink-500">
          {matchCountText(found.length, instructions.length)}.{only && ' Press Enter to open it.'}
        </p>
      )}
      {found.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="No instructions match"
          hint="Try part of an instruction’s name or of one of its tasks. A step, a part number or a document is found with Search in the sidebar."
          action={
            <Button variant="secondary" onClick={() => setQuery('')}>
              Clear the search
            </Button>
          }
        />
      ) : (
        <InstructionList found={found} words={words} />
      )}
    </>
  );
}
