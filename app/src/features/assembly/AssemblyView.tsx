import {
  assemblyProgress,
  formatMinutes,
  InitialsSchema,
  signOffOf,
  stepRef,
  stepsMinutes,
  totalMinutes,
  type AssemblySignOff,
  type AssemblySignOffs,
  type Item,
  type Section,
  type TaskProgress,
} from '@modig/shared';
import clsx from 'clsx';
import {
  Check,
  ChevronDown,
  CircleCheck,
  Flag,
  LoaderCircle,
  Search,
  Undo2,
  X,
} from 'lucide-react';
import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { formatDateTime } from '../../lib/format';
import { FlagSentNotice } from '../changeRequests/FlagSentNotice';
import { FlagStepDialog, type FlagTarget } from '../changeRequests/FlagStepDialog';
import { updateRecent } from '../search/recent';
import { GuideViewer } from '../guides/GuideViewer';
import { PictureTile } from '../qualityChecks/PictureTile';
import type { IssueIndex } from '../templates/document/issues';
import { ISSUE_OUTLINE } from '../templates/document/layout';
import { IssueNote } from '../templates/document/parts';
import {
  departmentCounts,
  isFiltering,
  NO_FILTER,
  shownTasks,
  type ShownTask,
  type StepFilter,
} from './search';
import { BoltList, DocumentList, PartList, StepFacts } from './StepParts';
import { ASSEMBLY_GUIDE_WORDING, stepCountText } from './wording';

/**
 * Signing the steps off on a machine: who signed what, and how to sign and take a sign-off back.
 * Without it the instruction is only read.
 */
export type Signing = {
  signOffs: AssemblySignOffs;
  /** The initials steps are signed with; '' while none are entered (signing then asks for them). */
  initials: string;
  /**
   * Sign these steps as done: with `initials` when the field next to a step's button was changed
   * (they then become the ones to sign with), else with the ones above.
   */
  onSign: (itemIds: string[], initials?: string) => void;
  /** Take a step's sign-off back. */
  onUnsign: (itemId: string) => void;
  /** Whether the user may take this sign-off back (their own; an admin anyone's). */
  canUnsign: (signOff: AssemblySignOff) => boolean;
  /** The steps being signed or unsigned right now. */
  pending: ReadonlySet<string>;
  /** The signer's name for a sign-off's account, for its tooltip. */
  personName: (email: string) => string;
};

/** Signing and unsigning, as functions that stay the same between renders. */
type SignActions = Pick<Signing, 'onSign' | 'onUnsign'>;

type Props = {
  sections: Section[];
  issues: IssueIndex;
  signing?: Signing | undefined;
  /**
   * Where a step is flagged for change from (the instruction, and the machine when on one):
   * every step then has a small flag button that opens a form for what is wrong.
   */
  flagFor?: FlagTarget | undefined;
};

/**
 * An assembly instruction to read: its tasks, each with its steps as cards (picture, what to do,
 * instructions, bolts, parts and documents). A search box and the departments narrow it to the
 * steps someone needs; the list of tasks jumps to one. A step's picture opens its pictures large.
 */
export function AssemblyView({ sections, issues, signing, flagFor }: Props) {
  // A search hit for an assy or part number opens the instruction on its steps ("?q=82265").
  const [params] = useSearchParams();
  const [filter, setFilter] = useState<StepFilter>(() => ({
    ...NO_FILTER,
    query: params.get('q') ?? '',
  }));
  // A link to one step or task ("#row-{id}", "#section-{id}", from the search or from Continue):
  // brought into view once it is drawn, the step outlined.
  const location = useLocation();
  const linkedRow = location.hash.startsWith('#row-') ? location.hash.slice('#row-'.length) : null;
  useEffect(() => {
    const id = location.hash.slice(1);
    const element = id ? document.getElementById(id) : null;
    element?.scrollIntoView({ block: id.startsWith('row-') ? 'center' : 'start' });
  }, [location.hash, location.key]);
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  // Another search hit opened on the same page (the next instruction, another number, another
  // step) starts from what its address asks for. The page stays mounted from hit to hit, so
  // without this the box kept the search before, and the step linked to was filtered away. A
  // link to a task ("#section-") is the task list's own and keeps what is typed.
  const asked = `${location.pathname}|${params.get('q') ?? ''}|${linkedRow ?? ''}`;
  const [askedFor, setAskedFor] = useState(asked);
  if (asked !== askedFor) {
    setAskedFor(asked);
    setFilter({ ...NO_FILTER, query: params.get('q') ?? '' });
    setFolded(new Set());
  }
  const [picturesOf, setPicturesOf] = useState<string | null>(null);
  const departments = useMemo(() => departmentCounts(sections), [sections]);
  // On a machine: only the steps still to sign.
  const [hideSigned, setHideSigned] = useState(false);
  const [signingTask, setSigningTask] = useState<string | null>(null);
  // The step being flagged for change, and whether one was just sent.
  const [flagging, setFlagging] = useState<string | null>(null);
  const [flagSent, setFlagSent] = useState(false);
  const flagged = flagging === null ? null : findStep(sections, flagging);
  const signOffs = signing?.signOffs;
  // How to sign, the same functions for as long as the page is open: a step's card is then drawn
  // again only when something of its own changes, not for every sign-off elsewhere.
  const latestSigning = useRef(signing);
  useEffect(() => {
    latestSigning.current = signing;
  });
  const signActions = useMemo<SignActions>(
    () => ({
      onSign: (itemIds, initials) => latestSigning.current?.onSign(itemIds, initials),
      onUnsign: (itemId) => latestSigning.current?.onUnsign(itemId),
    }),
    [],
  );
  const progress = useMemo(
    () => (signOffs ? assemblyProgress(sections, signOffs) : null),
    [sections, signOffs],
  );
  // The steps follow the search box a moment behind, so typing stays quick in a long instruction.
  const shownFilter = useDeferredValue(filter);
  const tasks = useMemo(() => {
    const shown = shownTasks(sections, shownFilter);
    if (!hideSigned || !signOffs) return shown;
    return shown
      .map((task) => ({
        ...task,
        steps: task.steps.filter(({ item }) => !signOffOf(signOffs, item.id)),
      }))
      .filter((task) => task.steps.length > 0);
  }, [sections, shownFilter, hideSigned, signOffs]);
  const filtering = isFiltering(shownFilter) || (hideSigned && signing !== undefined);
  const viewing = picturesOf === null ? null : findStep(sections, picturesOf);

  if (sections.length === 0) {
    return (
      <p className="py-12 text-center text-sm text-ink-500">
        This assembly instruction has no tasks yet.
      </p>
    );
  }

  const toggle = (sectionId: string) =>
    setFolded((current) => {
      const next = new Set(current);
      if (!next.delete(sectionId)) next.add(sectionId);
      return next;
    });
  const shownSteps = tasks.reduce((count, task) => count + task.steps.length, 0);

  return (
    <>
      <div className="mb-6 space-y-3">
        <div className="relative max-w-md">
          <Search
            size={16}
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-500"
          />
          <input
            type="search"
            aria-label="Search the steps"
            placeholder="Search steps, part numbers, bolts…"
            value={filter.query}
            onChange={(event) => setFilter({ ...filter, query: event.target.value })}
            className="h-10 w-full rounded-md border border-ink-500/80 bg-surface pr-3 pl-9 text-sm text-ink-900 shadow-xs placeholder:text-ink-500 hover:border-ink-600 focus-visible:border-brand-600 focus-visible:outline-1 focus-visible:outline-offset-0 dark:border-ink-400"
          />
        </div>
        {departments.length > 1 && (
          <div role="group" aria-label="Department" className="flex flex-wrap gap-1.5">
            <DepartmentChip
              label="All"
              pressed={filter.department === ''}
              onClick={() => setFilter({ ...filter, department: '' })}
            />
            {departments.map(({ name, steps }) => (
              <DepartmentChip
                key={name}
                label={name}
                count={steps}
                pressed={filter.department === name}
                onClick={() =>
                  setFilter({ ...filter, department: filter.department === name ? '' : name })
                }
              />
            ))}
          </div>
        )}
        {signing && (
          <label className="flex w-fit items-center gap-2 text-sm text-ink-800">
            <input
              type="checkbox"
              checked={hideSigned}
              onChange={(event) => setHideSigned(event.target.checked)}
              className="size-4 accent-brand-600"
            />
            Only steps not signed yet
          </label>
        )}
        {filtering && (
          <p
            role="status"
            className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-600"
          >
            <span>
              {shownSteps === 0
                ? 'No steps match.'
                : `${stepCountText(shownSteps)} in ${tasks.length === 1 ? '1 task' : `${tasks.length} tasks`}.`}
            </span>
            <button
              type="button"
              onClick={() => {
                setFilter(NO_FILTER);
                setHideSigned(false);
              }}
              className="inline-flex items-center gap-1 rounded-sm font-medium text-brand-700 hover:text-brand-800"
            >
              <X size={14} aria-hidden="true" />
              Show all steps
            </button>
          </p>
        )}
      </div>

      {/* The list of tasks beside the steps on a wide sheet, and wider on a desktop's (a sheet
          wider than a tablet's ever is), where a task's whole name is read in it. */}
      <div className="grid grid-cols-1 gap-8 @min-[60rem]:grid-cols-[13rem_minmax(0,1fr)] @min-[72rem]:grid-cols-[16rem_minmax(0,1fr)] @min-[80rem]:grid-cols-[18rem_minmax(0,1fr)]">
        <TaskOutline
          tasks={tasks}
          sections={sections}
          filtering={filtering}
          progress={progress?.tasks}
        />
        <div className="min-w-0">
          {tasks.map((task) => (
            <TaskSection
              key={task.section.id}
              task={task}
              filtering={filtering}
              // A search shows what it found, folded or not.
              folded={!filtering && folded.has(task.section.id)}
              onToggle={() => toggle(task.section.id)}
              issues={issues}
              onOpenPictures={setPicturesOf}
              signing={signing}
              signActions={signActions}
              linkedRow={linkedRow}
              onFlag={flagFor ? setFlagging : undefined}
              progress={progress?.tasks.find((entry) => entry.sectionId === task.section.id)}
              onSignTask={() => setSigningTask(task.section.id)}
            />
          ))}
        </div>
      </div>

      {flagFor && flagging !== null && flagged && (
        <FlagStepDialog
          target={flagFor}
          itemId={flagging}
          stepRef={flagged.ref}
          stepText={flagged.item.text}
          onSent={() => setFlagSent(true)}
          onClose={() => setFlagging(null)}
        />
      )}
      {flagSent && <FlagSentNotice onDismiss={() => setFlagSent(false)} />}
      {signing && signingTask !== null && (
        <SignTaskDialog
          sections={sections}
          sectionId={signingTask}
          signing={signing}
          onClose={() => setSigningTask(null)}
        />
      )}
      {viewing?.item.guide && (
        <GuideViewer
          rowRef={viewing.ref}
          rowText={viewing.item.text}
          guide={viewing.item.guide}
          wording={ASSEMBLY_GUIDE_WORDING}
          onClose={() => setPicturesOf(null)}
        />
      )}
    </>
  );
}

/** How far below the top of the window a task's heading counts as reached (the sticky headers). */
const READING_LINE = 140;

/**
 * The task being read: the last one whose heading has reached the top of the window, or the
 * first while none has. Followed as anything scrolls (the page, or a container around it).
 */
function useCurrentTask(tasks: readonly ShownTask[]): string | null {
  const [current, setCurrent] = useState<string | null>(null);
  const idsKey = tasks.map((task) => task.section.id).join(' ');
  useEffect(() => {
    const ids = idsKey ? idsKey.split(' ') : [];
    let frame = 0;
    const measure = () => {
      frame = 0;
      let reached: string | null = ids[0] ?? null;
      for (const id of ids) {
        const element = document.getElementById(`section-${id}`);
        if (element && element.getBoundingClientRect().top <= READING_LINE) reached = id;
      }
      setCurrent(reached);
    };
    // Once per frame however many scroll events arrive.
    const onScroll = () => {
      frame ||= requestAnimationFrame(measure);
    };
    onScroll();
    // Captured, so a scrolling container's events count too (they don't bubble).
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('scroll', onScroll, { capture: true });
      window.removeEventListener('resize', onScroll);
    };
  }, [idsKey]);
  return current;
}

/** Asks before a whole task's remaining steps are signed in one go. */
function SignTaskDialog({
  sections,
  sectionId,
  signing,
  onClose,
}: {
  sections: readonly Section[];
  sectionId: string;
  signing: Signing;
  onClose: () => void;
}) {
  const index = sections.findIndex((section) => section.id === sectionId);
  const section = sections[index];
  const remaining = (section?.items ?? []).filter((item) => !signOffOf(signing.signOffs, item.id));
  if (!section || remaining.length === 0) return null;
  return (
    <ConfirmDialog
      title={`Sign task ${index + 1} as done?`}
      message={`${remaining.length === 1 ? 'The remaining step' : `All ${remaining.length} remaining steps`} of “${section.title || 'Untitled task'}” ${remaining.length === 1 ? 'is' : 'are'} signed as done by ${signing.initials}.`}
      confirmLabel="Sign task"
      onConfirm={() => {
        onClose();
        signing.onSign(remaining.map((item) => item.id));
      }}
      onCancel={onClose}
    />
  );
}

function findStep(sections: readonly Section[], itemId: string) {
  for (const [taskIndex, section] of sections.entries()) {
    const stepIndex = section.items.findIndex((item) => item.id === itemId);
    const item = section.items[stepIndex];
    if (item) return { item, ref: stepRef(taskIndex, stepIndex) };
  }
  return null;
}

function DepartmentChip({
  label,
  count,
  pressed,
  onClick,
}: {
  label: string;
  count?: number;
  pressed: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={clsx(
        'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors',
        pressed
          ? 'border-brand-600 bg-brand-50 text-brand-800'
          : 'border-ink-300 bg-surface text-ink-700 hover:border-ink-400 hover:bg-ink-50',
      )}
    >
      {label}
      {count !== undefined && <span className="text-xs text-ink-500 tabular-nums">{count}</span>}
    </button>
  );
}

/** The tasks as a list of links that stays in view beside the steps on a wide sheet. */
function TaskOutline({
  tasks,
  sections,
  filtering,
  progress,
}: {
  tasks: ShownTask[];
  sections: Section[];
  filtering: boolean;
  /** On a machine: how far each task has come. */
  progress?: TaskProgress[] | undefined;
}) {
  // The task being read, the one at the top of the window, is followed here and not in the
  // view: scrolling past a task then redraws these few links, not every step of the instruction.
  const location = useLocation();
  const currentId = useCurrentTask(tasks);
  // Where one is in the instruction is remembered with the page, for Continue in the search.
  useEffect(() => {
    const index = sections.findIndex((section) => section.id === currentId);
    const section = sections[index];
    if (!section) return;
    updateRecent(location.pathname, {
      hash: `#section-${section.id}`,
      // "Task 3 · Mount the base"; a task that is only called "Task 3" is not said twice.
      place: /^task\s*\d+$/i.test(section.title.trim())
        ? section.title.trim()
        : `Task ${index + 1}${section.title ? ` · ${section.title}` : ''}`,
    });
  }, [currentId, sections, location.pathname]);
  // The list scrolls on its own when it is longer than the window: the task being read is kept
  // in sight in it, without moving the page.
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const nav = listRef.current?.parentElement;
    const link = currentId
      ? listRef.current?.querySelector<HTMLElement>(`[data-task-link="${CSS.escape(currentId)}"]`)
      : null;
    if (!nav || !link || nav.scrollHeight <= nav.clientHeight) return;
    const box = nav.getBoundingClientRect();
    const at = link.getBoundingClientRect();
    if (at.top < box.top) nav.scrollTop -= box.top - at.top + 8;
    else if (at.bottom > box.bottom) nav.scrollTop += at.bottom - box.bottom + 8;
  }, [currentId]);
  const of = (sectionId: string) => progress?.find((entry) => entry.sectionId === sectionId);
  return (
    <nav
      aria-label="Tasks"
      className="self-start @min-[60rem]:sticky @min-[60rem]:top-24 @min-[60rem]:max-h-[calc(100dvh-8rem)] @min-[60rem]:overflow-y-auto"
    >
      <p className="mb-2 flex items-baseline justify-between gap-2 text-xs font-medium tracking-wide text-ink-500 uppercase">
        Tasks
        <span className="font-normal tracking-normal normal-case tabular-nums">
          {formatMinutes(totalMinutes(sections))}
        </span>
      </p>
      <ol
        ref={listRef}
        className="flex flex-wrap gap-1 @min-[60rem]:block @min-[60rem]:space-y-0.5"
      >
        {tasks.map(({ section, index, steps }) => (
          <li key={section.id}>
            <a
              href={`#section-${section.id}`}
              data-task-link={section.id}
              // A name cut where the column ends is read whole on hover.
              title={section.title || undefined}
              // The task being read stands out: a filled row with a bar at its edge.
              aria-current={section.id === currentId ? 'location' : undefined}
              className={clsx(
                'max-@min-[60rem]:border flex items-baseline gap-2 rounded-md px-2 py-1.5 text-sm transition-colors',
                section.id === currentId
                  ? 'max-@min-[60rem]:border-brand-600 bg-brand-50 font-semibold text-brand-800 shadow-[inset_3px_0_0_var(--color-brand-600)]'
                  : 'max-@min-[60rem]:border-ink-200 text-ink-700 hover:bg-ink-100 hover:text-ink-900',
              )}
            >
              {of(section.id)?.done ? (
                <CircleCheck
                  size={15}
                  aria-label="Completed"
                  className="w-5 shrink-0 translate-y-0.5 text-ok-fg"
                />
              ) : (
                <span className="w-5 shrink-0 text-right text-xs font-semibold text-ink-500 tabular-nums">
                  {index + 1}
                </span>
              )}
              <span
                className={clsx(
                  // Cut on one line in a narrow column; on a desktop's the whole name, on as
                  // many lines as it takes.
                  'min-w-0 flex-1 truncate @min-[72rem]:wrap-break-word @min-[72rem]:whitespace-normal',
                  of(section.id)?.done && section.id !== currentId && 'font-medium text-ok-fg',
                )}
              >
                {section.title || 'Untitled task'}
              </span>
              <span className="shrink-0 text-xs text-ink-500 tabular-nums">
                {filtering
                  ? steps.length
                  : of(section.id)
                    ? `${of(section.id)!.signed}/${section.items.length}`
                    : section.items.length}
              </span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function TaskSection({
  task,
  filtering,
  folded,
  onToggle,
  issues,
  onOpenPictures,
  signing,
  signActions,
  linkedRow,
  onFlag,
  progress,
  onSignTask,
}: {
  task: ShownTask;
  filtering: boolean;
  folded: boolean;
  onToggle: () => void;
  issues: IssueIndex;
  onOpenPictures: (itemId: string) => void;
  signing?: Signing | undefined;
  signActions: SignActions;
  /** The step a link led to, outlined. */
  linkedRow: string | null;
  onFlag?: ((itemId: string) => void) | undefined;
  progress?: TaskProgress | undefined;
  onSignTask: () => void;
}) {
  const { section, index, steps } = task;
  const done = progress?.done ?? false;
  const sectionIssues = issues.sections.get(section.id);
  const titleId = `section-title-${section.id}`;
  return (
    <section
      id={`section-${section.id}`}
      aria-labelledby={titleId}
      className="mt-8 scroll-mt-24 first:mt-0"
    >
      <div className={clsx(sectionIssues && ISSUE_OUTLINE)}>
        <h2 id={titleId}>
          <button
            type="button"
            aria-expanded={!folded}
            disabled={filtering}
            onClick={onToggle}
            className={clsx(
              'flex min-h-12 w-full items-center gap-3 rounded-md border px-3 py-2 text-left transition-colors',
              done
                ? 'border-ok-fg bg-ok-bg'
                : clsx(
                    'border-ink-200 enabled:hover:border-ink-300',
                    sectionIssues ? 'bg-inherit' : 'bg-ink-50',
                  ),
            )}
          >
            <span
              className={clsx(
                'flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white tabular-nums',
                done ? 'bg-ok-fg' : 'bg-brand-600',
              )}
            >
              {done ? <Check size={16} strokeWidth={3} aria-hidden="true" /> : index + 1}
            </span>
            <span className="min-w-0 flex-1 text-base font-semibold wrap-break-word text-ink-900">
              {section.title || <span className="font-normal text-ink-500">Untitled task</span>}
            </span>
            {done && <span className="shrink-0 text-sm font-semibold text-ok-fg">Completed</span>}
            <span
              className={clsx(
                'shrink-0 text-xs tabular-nums',
                done ? 'text-ok-fg' : 'text-ink-500',
              )}
            >
              {filtering
                ? `${steps.length} of ${section.items.length}`
                : progress
                  ? `${progress.signed} of ${progress.steps} signed`
                  : `${stepCountText(section.items.length)} · ${formatMinutes(stepsMinutes(section.items))}`}
            </span>
            {!filtering && (
              <ChevronDown
                size={16}
                aria-hidden="true"
                className={clsx(
                  'shrink-0 text-ink-500 transition-transform',
                  folded && '-rotate-90',
                )}
              />
            )}
          </button>
        </h2>
        {sectionIssues && <IssueNote id={`issues-${section.id}`} messages={sectionIssues} />}
      </div>
      {!folded &&
        (steps.length === 0 ? (
          <p className="py-3 pl-3 text-sm text-ink-500">No steps in this task yet.</p>
        ) : (
          <ol className="space-y-2 pt-2">
            {steps.map(({ item, stepIndex }) => (
              <StepCard
                key={item.id}
                item={item}
                stepLabel={stepRef(index, stepIndex)}
                issues={issues.items.get(item.id)}
                onOpenPictures={onOpenPictures}
                sign={signing && signActions}
                signOff={signing && signOffOf(signing.signOffs, item.id)}
                signedBy={signedBy(signing, item.id)}
                canUnsign={canUnsign(signing, item.id)}
                busy={signing?.pending.has(item.id) ?? false}
                // Only an unsigned step shows them: a signed one is left alone while they are typed.
                initials={signing && !signOffOf(signing.signOffs, item.id) ? signing.initials : ''}
                linked={linkedRow === item.id}
                onFlag={onFlag}
              />
            ))}
            {signing && progress && !done && progress.steps - progress.signed > 1 && (
              <li className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={onSignTask}
                  disabled={!signing.initials}
                  className="inline-flex h-9 items-center gap-2 rounded-md border border-ink-300 bg-surface px-3 text-sm font-medium text-ink-800 transition-colors hover:border-ok-fg hover:bg-ok-bg hover:text-ok-fg disabled:opacity-50"
                >
                  <Check size={16} aria-hidden="true" />
                  Sign the whole task ({progress.steps - progress.signed} steps left)
                </button>
              </li>
            )}
          </ol>
        ))}
    </section>
  );
}

/** Who signed the step, by name, for its tooltip. */
function signedBy(signing: Signing | undefined, itemId: string): string | undefined {
  const signOff = signing && signOffOf(signing.signOffs, itemId);
  return signing && signOff ? signing.personName(signOff.by) : undefined;
}

function canUnsign(signing: Signing | undefined, itemId: string): boolean {
  const signOff = signing && signOffOf(signing.signOffs, itemId);
  return signing !== undefined && signOff !== undefined && signing.canUnsign(signOff);
}

/**
 * A step's sign-off: a small field with the initials to sign with, and the button. The field
 * starts as the initials last signed with on this device (the signed-in user's at first) and can
 * be overtyped for this sign-off, as on a tablet several people share; Enter in it signs too.
 */
function SignField({
  stepRef: ref,
  itemId,
  busy,
  initials: current,
  onSign,
}: {
  stepRef: string;
  itemId: string;
  busy: boolean;
  /** The initials the page signs with. */
  initials: string;
  onSign: Signing['onSign'];
}) {
  // What was typed here; null shows the initials the page signs with.
  const [typed, setTyped] = useState<string | null>(null);
  const text = typed ?? current;
  const initials = InitialsSchema.safeParse(text);
  const sign = () => {
    if (!initials.success || busy) return;
    onSign([itemId], initials.data);
    setTyped(null);
  };
  return (
    <div className="flex items-center gap-2">
      <input
        aria-label={`Initials for step ${ref}`}
        aria-invalid={text !== '' && !initials.success ? true : undefined}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={5}
        placeholder="Initials"
        value={text}
        onChange={(event) => setTyped(event.target.value.toLocaleUpperCase('sv'))}
        onKeyDown={(event) => {
          if (event.key === 'Enter') sign();
        }}
        className="h-10 w-20 rounded-md border border-ink-500/80 bg-surface px-2 text-center text-sm font-semibold tracking-wide text-ink-900 shadow-xs placeholder:font-normal placeholder:tracking-normal placeholder:text-ink-500 hover:border-ink-600 focus-visible:border-brand-600 focus-visible:outline-1 focus-visible:outline-offset-0 aria-invalid:border-nok-fg dark:border-ink-400"
      />
      <button
        type="button"
        disabled={busy || !initials.success}
        aria-label={`Sign step ${ref} as done`}
        title={initials.success ? undefined : 'Enter your initials first'}
        onClick={sign}
        className="inline-flex h-10 items-center gap-2 rounded-md bg-ok-fg px-4 text-sm font-semibold text-white shadow-xs transition-opacity hover:opacity-90 disabled:bg-ink-200 disabled:text-ink-500 disabled:shadow-none dark:text-ink-50"
      >
        {busy ? (
          <LoaderCircle size={16} aria-hidden="true" className="animate-spin" />
        ) : (
          <Check size={16} strokeWidth={3} aria-hidden="true" />
        )}
        Sign as done
      </button>
    </div>
  );
}

/**
 * One step. Remembered between renders: an instruction has hundreds, and a search, a sign-off or
 * a dialog opening elsewhere must not draw them all again.
 */
const StepCard = memo(function StepCard({
  item,
  stepLabel: ref,
  issues,
  onOpenPictures,
  sign,
  signOff,
  signedBy: signer,
  canUnsign: mayUnsign = false,
  busy = false,
  initials = '',
  linked = false,
  onFlag,
}: {
  item: Item;
  /** "1.3" */
  stepLabel: string;
  issues: string[] | undefined;
  onOpenPictures: (itemId: string) => void;
  /** On a machine: how the step is signed. Without it the step is only read. */
  sign?: SignActions | undefined;
  signOff?: AssemblySignOff | undefined;
  /** The signer's name, for the sign-off's tooltip. */
  signedBy?: string | undefined;
  /** Whether the user may take the sign-off back. */
  canUnsign?: boolean;
  /** Being signed or unsigned right now. */
  busy?: boolean;
  /** The initials the page signs with. */
  initials?: string;
  /** A link led here: the card is outlined. */
  linked?: boolean;
  /** Opens the form to say what is wrong with the step. */
  onFlag?: ((itemId: string) => void) | undefined;
}) {
  const step = item.assembly ?? {};
  const pictures = (item.guide?.images.length ?? 0) > 0;
  const description = item.guide?.description?.trim();
  const fasteners = step.fasteners ?? [];
  const documents = step.documents ?? [];
  const hasParts = Boolean(
    step.partNumbers?.length || step.assyNumber?.trim() || step.assyName?.trim(),
  );
  return (
    <li id={`row-${item.id}`} className="scroll-mt-24">
      <div
        className={clsx(
          'grid gap-x-4 gap-y-3 rounded-lg border p-3 transition-shadow duration-500 @min-[36rem]:p-4',
          linked && 'shadow-[0_0_0_3px_var(--color-brand-500)]',
          pictures && '@min-[36rem]:grid-cols-[11rem_minmax(0,1fr)]',
          issues
            ? 'border-nok-fg bg-nok-bg'
            : signOff
              ? 'border-ok-border bg-ok-bg'
              : 'border-ink-200 bg-surface',
        )}
      >
        {pictures && (
          <div className="max-w-56 self-start @min-[36rem]:max-w-none">
            <PictureTile
              guide={item.guide}
              rowRef={ref}
              onOpen={() => onOpenPictures(item.id)}
              editable={false}
              step
            />
          </div>
        )}
        <div className="min-w-0 space-y-3">
          <div>
            <div className="flex items-start gap-2">
              <p className="flex min-w-0 flex-1 items-baseline gap-2.5">
                <span className="shrink-0 text-sm font-semibold text-brand-700 tabular-nums">
                  {ref}
                </span>
                <span className="min-w-0 text-base leading-6 font-semibold wrap-break-word text-ink-900">
                  {item.text || <span className="font-normal text-ink-500">Empty step</span>}
                </span>
              </p>
              {onFlag && (
                <button
                  type="button"
                  onClick={() => onFlag(item.id)}
                  aria-label={`Something is wrong with step ${ref}`}
                  title="Something wrong? Tell the admins"
                  className="-mt-1 -mr-1 flex size-8 shrink-0 items-center justify-center rounded-md text-ink-400 transition-colors hover:bg-ink-100 hover:text-nok-fg pointer-coarse:size-10"
                >
                  <Flag size={15} aria-hidden="true" />
                </button>
              )}
            </div>
            <StepFacts step={step} className="mt-2" />
          </div>
          {description && (
            // No wider than reads well, however wide the card is.
            <p className="max-w-[85ch] text-sm leading-6 wrap-break-word whitespace-pre-line text-ink-800">
              {description}
            </p>
          )}
          {(fasteners.length > 0 || hasParts) && (
            <div className="grid gap-x-8 gap-y-3 @min-[44rem]:grid-cols-2">
              {fasteners.length > 0 && <BoltList fasteners={fasteners} stepRef={ref} />}
              {hasParts && <PartList step={step} stepRef={ref} />}
            </div>
          )}
          {documents.length > 0 && <DocumentList documents={documents} />}
          {sign && (
            <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2 border-t border-ink-200/70 pt-3">
              {signOff ? (
                <>
                  <p
                    className="mr-auto flex items-center gap-2 text-sm font-semibold text-ok-fg"
                    title={signer ? `Signed by ${signer}` : undefined}
                  >
                    <CircleCheck size={18} aria-hidden="true" className="shrink-0" />
                    <span>
                      Done · {signOff.initials}
                      <span className="ml-2 text-xs font-normal text-ink-500 tabular-nums">
                        {formatDateTime(signOff.at)}
                      </span>
                    </span>
                  </p>
                  {mayUnsign && (
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`Take back the sign-off of step ${ref}`}
                      onClick={() => sign.onUnsign(item.id)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-ink-600 transition-colors hover:bg-ink-100 hover:text-ink-900 disabled:opacity-50"
                    >
                      {busy ? (
                        <LoaderCircle size={13} aria-hidden="true" className="animate-spin" />
                      ) : (
                        <Undo2 size={13} aria-hidden="true" />
                      )}
                      Undo
                    </button>
                  )}
                </>
              ) : (
                <SignField
                  stepRef={ref}
                  itemId={item.id}
                  busy={busy}
                  initials={initials}
                  onSign={sign.onSign}
                />
              )}
            </div>
          )}
        </div>
      </div>
      {issues && <IssueNote id={`issues-${item.id}`} messages={issues} />}
    </li>
  );
});
