import {
  APP_NAME,
  deriveDeviations,
  hasRole,
  MAX_SPOT_CHECK_ABOUT,
  validateForFinalise,
  type AnnotatedImage,
  type FinaliseIssue,
  type FollowUpRequest,
  type Inspection,
  type InspectionDeviation,
  type InspectionDraftInput,
} from '@modig/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Lock, LockOpen, Plus, Printer, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate } from 'react-router';
import { ActionMenu } from '../../components/ActionMenu';
import { Breadcrumbs } from '../../components/Breadcrumbs';
import { Button } from '../../components/Button';
import { Callout } from '../../components/Callout';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { INPUT } from '../../components/Field';
import { ApiRequestError, errorMessage, isConflict } from '../../lib/api';
import { AutosaveAlerts } from '../../lib/autosave/AutosaveAlerts';
import { LeaveDialog } from '../../lib/autosave/LeaveDialog';
import { SaveStatus } from '../../lib/autosave/SaveStatus';
import { useAutosave } from '../../lib/autosave/useAutosave';
import { useLeaveGuard } from '../../lib/autosave/useLeaveGuard';
import { useReload } from '../../lib/autosave/useReload';
import { formatDateTime } from '../../lib/format';
import { useCurrentUser } from '../../lib/useMe';
import { usePersonName } from '../../lib/usePeople';
import { modelName, useSettings } from '../../lib/useSettings';
import { useFollowUps, usePendingFollowUps, useSetFollowUp } from '../deviationLog/queries';
import { DeleteInspectionDialog } from '../inspections/DeleteInspectionDialog';
import { DeviationCard } from '../inspections/DeviationCard';
import { draftOf, sameDraft } from '../inspections/draft';
import {
  newExtraDeviation,
  removeExtra,
  updateExtra,
  type ExtraDeviationPatch,
} from '../inspections/extras';
import { deviationCardId, extraDescriptionId, extraIssues } from '../inspections/issues';
import {
  changeState,
  fetchInspection,
  finaliseIssuesOf,
  inspectionKeys,
  isUnavailable,
  saveInspection,
  useDeleteInspection,
  type LoadedInspection,
  type StateChange,
} from '../inspections/queries';
import { StateBadge } from '../inspections/StateBadge';
import { StateChangeDialog, type StateOutcome } from '../inspections/StateChangeDialog';
import { useIgnoreStrayDrops } from '../inspections/useIgnoreStrayDrops';
import { machineHref } from '../machines/model';
import { machineKeys } from '../machines/queries';
import { MACHINE_SECTIONS } from '../machines/sections';
import { spotCheckPrintHref } from '../print/links';
import { findingsText, removalQuestion, SPOT_CHECK_NOUN, withAbout } from './model';

type Props = {
  /** Read once, when the page opens; from then on the page's own state is the truth. */
  loaded: LoadedInspection;
  /** Loads the spot check again and reopens the page on it; false if loading failed. */
  onReload: () => Promise<boolean>;
  /** A finding's key: the page opens at its card (the deviation log's links). */
  initialFinding?: string;
};

/** What only the server changes: whether it is locked, and by whom. */
type ServerState = Pick<Inspection, 'state' | 'finalisedAt' | 'finalisedBy'>;

type DialogState = { change: 'finalise'; issues: FinaliseIssue[] } | { change: 'reopen' };

const NO_ISSUES: FinaliseIssue[] = [];
/** Until the settings have loaded: one array, so the cards don't re-render for it. */
const NO_CHOICES: readonly string[] = [];
const NO_RESULTS = {};

/**
 * One spot check: an inspection made on the fly on a machine. No checklist: a line on what was
 * looked at, and a card per finding (title, description, severity, who has it, and photos marked
 * up as anywhere else), autosaved. Each finding is a deviation of the machine, followed up here
 * and in the deviation log. Finalise locks what was found; an admin can reopen it.
 */
export function SpotCheckEditor({ loaded, onReload, initialFinding }: Props) {
  const { inspection } = loaded;
  const { id, number, templateSnapshot } = inspection;
  const noun = SPOT_CHECK_NOUN;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const isAdmin = hasRole(useCurrentUser().roles, 'admin');
  const settings = useSettings();
  const responsibles = settings.data?.responsibles ?? NO_CHOICES;
  const categories = settings.data?.deviationCategories ?? NO_CHOICES;
  const personName = usePersonName();
  const idPrefix = useId();
  const machineName = inspection.front.machineName;
  // Back to its machine, at its spot checks; without one (it never is), the machines.
  const machinePage = inspection.machineRef ? machineHref(inspection.machineRef) : '/machines';
  useIgnoreStrayDrops();

  const [draft, setDraft] = useState<InspectionDraftInput>(() => draftOf(inspection));
  // The latest draft, for event handlers that run before React re-renders.
  const draftRef = useRef(draft);
  const [server, setServer] = useState<ServerState>(() => serverState(inspection));
  const finalised = server.state === 'finalised';

  // The machine's page and the lists are fetched again when they are next shown.
  const markStale = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: inspectionKeys.list, refetchType: 'none' });
    void queryClient.invalidateQueries({ queryKey: machineKeys.all, refetchType: 'none' });
  }, [queryClient]);

  const [saver, saveState] = useAutosave<InspectionDraftInput>({
    etag: loaded.etag,
    save: async (input, ifMatch) => {
      const saved = await saveInspection(id, input, ifMatch);
      markStale();
      return saved.etag;
    },
    // After saves that failed on the way, a 412 may be our own doing: was one of them stored?
    reconcile: async () => {
      const current = await fetchInspection(id);
      return { etag: current.etag, value: draftOf(current.inspection) };
    },
    equals: sameDraft,
  });
  const saveAll = useCallback(() => saver.flush(), [saver]);

  const dirty = saveState.status !== 'saved';
  // A photo open in the editor with marks: leaving asks first, saving can't keep them.
  const [editorDirty, setEditorDirty] = useState(false);
  // Once deleted (admins), there is nothing left to save: the page just goes.
  const [deleted, setDeleted] = useState(false);
  const leaveGuard = useLeaveGuard(dirty && !deleted, saveAll, editorDirty && !deleted);
  const reload = useReload(dirty, onReload);

  const update = useCallback(
    (patch: Partial<InspectionDraftInput>) => {
      const next = { ...draftRef.current, ...patch };
      draftRef.current = next;
      setDraft(next);
      saver.change(next);
    },
    [saver],
  );
  const updateFinding = useCallback(
    (findingId: string, patch: ExtraDeviationPatch) =>
      update({ extraDeviations: updateExtra(draftRef.current.extraDeviations, findingId, patch) }),
    [update],
  );
  const updatePhotos = useCallback(
    ({ key }: InspectionDeviation, photos: AnnotatedImage[]) => updateFinding(key, { photos }),
    [updateFinding],
  );

  // After an attempt to finalise with problems, they stay marked until it is finalised.
  const [checking, setChecking] = useState(false);
  const issueKey =
    checking && !finalised
      ? JSON.stringify(validateForFinalise(withSnapshot(inspection, draft)))
      : '';
  const issues = useMemo(
    () => (issueKey ? (JSON.parse(issueKey) as FinaliseIssue[]) : NO_ISSUES),
    [issueKey],
  );
  const findingErrors = useMemo(() => extraIssues(issues), [issues]);

  // Same findings → same array, so the cards skip what is typed above them.
  const findingKey = JSON.stringify(
    deriveDeviations({
      templateSnapshot,
      results: NO_RESULTS,
      extraDeviations: draft.extraDeviations,
    }),
  );
  const findings = useMemo(() => JSON.parse(findingKey) as InspectionDeviation[], [findingKey]);

  // Each finding's follow-up (open or closed), as in the deviation log. Closing one saves pending
  // edits first, so a finding just written is on the server; once finalised there is nothing to
  // save.
  const followUps = useFollowUps(id);
  const { mutate: sendFollowUp } = useSetFollowUp();
  const pendingAll = usePendingFollowUps();
  const pendingFollowUps = useMemo(
    () =>
      new Set(
        [...pendingAll]
          .filter((pending) => pending.startsWith(`${id}/`))
          .map((pending) => pending.slice(id.length + 1)),
      ),
    [pendingAll, id],
  );
  const [followUpFailure, setFollowUpFailure] = useState<string | null>(null);
  const followUp = useCallback(
    (finding: InspectionDeviation, request: FollowUpRequest) => {
      setFollowUpFailure(null);
      const what = request.status === 'open' ? 'reopened' : 'closed';
      sendFollowUp(
        {
          inspectionId: id,
          kind: 'spot',
          key: finding.key,
          request,
          prepare: server.state === 'finalised' ? undefined : saveAll,
        },
        {
          onSuccess: markStale,
          onError: (failure) =>
            setFollowUpFailure(
              `${number} · ${finding.number} could not be ${what}. ${errorMessage(failure)}`,
            ),
        },
      );
    },
    [id, number, sendFollowUp, saveAll, server.state, markStale],
  );

  const addRef = useRef<HTMLButtonElement>(null);
  const addFinding = useCallback(() => {
    const finding = newExtraDeviation();
    // Rendered at once, so its title can take the focus.
    flushSync(() => update({ extraDeviations: [...draftRef.current.extraDeviations, finding] }));
    const field = document.getElementById(extraDescriptionId(finding.id));
    field?.focus({ preventScroll: true });
    field?.closest('article')?.scrollIntoView({ block: 'nearest' });
  }, [update]);
  const [removing, setRemoving] = useState<InspectionDeviation | null>(null);
  function removeFinding(finding: InspectionDeviation) {
    update({ extraDeviations: removeExtra(draftRef.current.extraDeviations, finding.key) });
    // Its own buttons are gone; carry on from "Add finding".
    addRef.current?.focus();
  }

  const titleRef = useRef<HTMLHeadingElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const [notice, setNotice] = useState<StateChange | null>(null);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [stateConflict, setStateConflict] = useState(false);

  // Finalise and Reopen swap places under the keyboard focus: the notice takes it instead.
  useEffect(() => {
    if (notice) noticeRef.current?.focus();
  }, [notice]);

  // Opened from the deviation log at one finding: at its card. It never changes, so this runs
  // once, when the page opens.
  useEffect(() => {
    if (!initialFinding) return;
    const card = document.getElementById(deviationCardId(initialFinding));
    card?.focus({ preventScroll: true });
    card?.scrollIntoView({ block: 'center' });
  }, [initialFinding]);

  const conflict = saveState.status === 'conflict' || stateConflict;

  /**
   * The print route loads the spot check from the server, so pending changes are saved first; if
   * that fails, the save status and its alert say why and nothing opens. It opens in a new tab.
   */
  async function print() {
    if (!(await saveAll())) return;
    window.open(spotCheckPrintHref(id, true), '_blank', 'noopener');
  }

  function openFinalise() {
    const found = validateForFinalise(withSnapshot(inspection, draftRef.current));
    if (found.length > 0) setChecking(true);
    setNotice(null);
    setDialog({ change: 'finalise', issues: found });
  }

  /**
   * Finalise or reopen the version on screen. Finalising saves pending edits first, so what is
   * locked is what the user sees. An answer lost on the way (network, timeout, 5xx, or a 412 for
   * a retry the server had already carried out) is checked by reading the spot check again.
   */
  async function change(action: StateChange): Promise<StateOutcome> {
    const verb = action === 'finalise' ? 'Finalise' : 'Reopen';
    if (action === 'finalise' && !(await saveAll())) {
      const state = saver.getState();
      if (state.status === 'conflict') return { kind: 'conflict' };
      return {
        kind: 'failed',
        message: `Your latest changes couldn’t be saved, so nothing was finalised. ${
          state.status === 'error' ? state.message : 'Check your connection and try again.'
        }`,
      };
    }
    try {
      adopt(await changeState(id, action, saver.etag()), action);
      return { kind: 'done' };
    } catch (failure) {
      const found = finaliseIssuesOf(failure);
      if (found) {
        setChecking(true);
        return { kind: 'issues', issues: found };
      }
      // The server changed nothing: the same request can simply be sent again.
      if (isUnavailable(failure)) {
        return { kind: 'failed', message: `${verb} didn’t complete – try again.` };
      }
      const refused =
        failure instanceof ApiRequestError && failure.status < 500 && failure.status !== 412;
      if (!refused) {
        const current = await fetchInspection(id).catch(() => null);
        const wanted = action === 'finalise' ? 'finalised' : 'in_progress';
        if (
          current?.inspection.state === wanted &&
          sameDraft(draftOf(current.inspection), draftRef.current)
        ) {
          adopt(current, action);
          return { kind: 'done' };
        }
      }
      if (isConflict(failure)) {
        setStateConflict(true);
        return { kind: 'conflict' };
      }
      return { kind: 'failed', message: errorMessage(failure) };
    }
  }

  function adopt({ inspection: changed, etag }: LoadedInspection, action: StateChange) {
    // Reopening carries on autosaving from this version.
    saver.setEtag(etag);
    setServer(serverState(changed));
    if (action === 'finalise') setChecking(false);
    setNotice(action);
    markStale();
  }

  const remove = useDeleteInspection(id);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  /**
   * Saves what is pending first, so the delete names the latest version; then autosave stops, so
   * no save or retry is sent after the delete. If the delete fails, it carries on.
   */
  function deleteSpotCheck() {
    remove.mutate(
      async () => {
        await saveAll();
        saver.dispose();
        return saver.etag();
      },
      {
        onSuccess: () => {
          void queryClient.invalidateQueries({ queryKey: machineKeys.all });
          setDeleted(true);
        },
        onError: (failure) => {
          saver.revive();
          // Stopping cleared the timer of a failed save's retry: retry it now.
          const state = saver.getState();
          if (state.status === 'error' && state.willRetry) void saver.flush();
          // Someone else's save got in first: the page is outdated, as after a finalise's 412.
          if (isConflict(failure)) setStateConflict(true);
        },
      },
    );
  }

  // After the render that let go of the leave guard: back to its machine.
  useEffect(() => {
    if (deleted) void navigate(machinePage, { replace: true });
  }, [deleted, navigate, machinePage]);

  const modelLabel = modelName(settings.data?.machineModels, inspection.front.modelCode);
  const about = draft.front.about ?? '';
  const by = draft.front.participants.join(', ') || personName(inspection.createdBy);
  // Once finalised there is nothing left to save: the header says so only if saving failed.
  const showSaveStatus = !finalised || saveState.status !== 'saved';
  const aboutId = `${idPrefix}-about`;
  const findingsId = `${idPrefix}-findings`;

  return (
    <div>
      <title>{`${number} · ${machineName} · ${APP_NAME}`}</title>
      <Breadcrumbs
        items={[
          { to: '/machines', label: 'Machines' },
          { to: machinePage, label: machineName || 'Machine' },
          { to: `${machinePage}#${MACHINE_SECTIONS.spot}`, label: 'Spot checks' },
        ]}
      />

      <header className="mt-2 mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-ink-200 pb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {/* Focusable from script: it takes the focus when a notice is dismissed. */}
            <h1
              ref={titleRef}
              tabIndex={-1}
              className="text-2xl font-semibold tracking-tight text-ink-900 outline-none"
            >
              Spot check <span className="tabular-nums">{number}</span>
            </h1>
            <StateBadge state={server.state} />
          </div>
          {/* Spaced, not separated by dots: on a narrow screen a dot would dangle at a line end. */}
          <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-sm text-ink-500">
            <span className="font-medium text-ink-700">{machineName}</span>
            <span>{modelLabel}</span>
            <span>S/N {draft.front.serialNumber.trim() || '—'}</span>
            <span className="tabular-nums">{draft.front.date}</span>
            <span>{by}</span>
            {finalised && server.finalisedAt && (
              <span>
                Finalised {formatDateTime(server.finalisedAt)}
                {server.finalisedBy && ` by ${personName(server.finalisedBy)}`}
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {showSaveStatus && (
            <SaveStatus
              state={saveState}
              conflict={stateConflict}
              onRetry={() => void saver.flush()}
              onReload={reload.askReload}
            />
          )}
          <Button variant="secondary" onClick={() => void print()}>
            <Printer size={16} aria-hidden="true" />
            Print
          </Button>
          {!finalised ? (
            <Button onClick={openFinalise} disabled={conflict}>
              <Lock size={16} aria-hidden="true" />
              Finalise
            </Button>
          ) : (
            // Inspectors never see Reopen: an admin reopens, as for any check.
            isAdmin && (
              <Button
                variant="secondary"
                onClick={() => {
                  setNotice(null);
                  setDialog({ change: 'reopen' });
                }}
                disabled={conflict}
              >
                <LockOpen size={16} aria-hidden="true" />
                Reopen
              </Button>
            )
          )}
          {isAdmin && (
            <ActionMenu
              label="Spot check actions"
              triggerData={{ 'data-inspection-menu': '' }}
              items={[
                {
                  label: 'Delete spot check',
                  icon: Trash2,
                  danger: true,
                  onSelect: () => {
                    remove.reset();
                    setConfirmingDelete(true);
                  },
                },
              ]}
            />
          )}
        </div>
      </header>

      <div className="mb-6 space-y-3 empty:hidden">
        <AutosaveAlerts
          conflict={conflict}
          dirty={dirty}
          state={saveState}
          reloadFailed={reload.failed}
          onReload={reload.askReload}
        />
        {issues.length > 0 && (
          <Callout
            tone="error"
            role="status"
            actions={
              <Button variant="secondary" onClick={openFinalise}>
                Show problems
              </Button>
            }
          >
            {issues.length === 1 ? 'One problem' : `${issues.length} problems`} to fix before
            finalising. They are marked in red.
          </Callout>
        )}
        {followUpFailure && (
          <Callout tone="error" role="alert" onDismiss={() => setFollowUpFailure(null)}>
            {followUpFailure}
          </Callout>
        )}
        {notice && (
          <div ref={noticeRef} tabIndex={-1} className="outline-none">
            <Callout
              tone="success"
              role="status"
              onDismiss={() => {
                setNotice(null);
                titleRef.current?.focus();
              }}
            >
              {notice === 'finalise' ? (
                <>
                  <strong className="font-semibold">Finalised.</strong> The spot check is locked;
                  only an admin can reopen it. Its findings stay open in the deviation log until
                  they are closed.
                </>
              ) : (
                <>
                  <strong className="font-semibold">Reopened.</strong> Changes are saved as you make
                  them until it is finalised again.
                </>
              )}
            </Callout>
          </div>
        )}
      </div>

      {finalised ? (
        about.trim() && (
          <p className="mb-6 text-sm wrap-break-word text-ink-700">
            <span className="text-ink-500">What was looked at: </span>
            {about}
          </p>
        )
      ) : (
        <div className="mb-6 rounded-lg border border-ink-200 bg-surface p-4">
          <label htmlFor={aboutId} className="mb-1 block text-xs font-medium text-ink-600">
            What was looked at <span className="font-normal text-ink-500">(optional)</span>
          </label>
          <input
            id={aboutId}
            type="text"
            maxLength={MAX_SPOT_CHECK_ABOUT}
            placeholder="A walk-round, an area, a delivery…"
            value={about}
            onChange={(event) =>
              update({ front: withAbout(draftRef.current.front, event.target.value) })
            }
            className={`${INPUT} h-9`}
          />
        </div>
      )}

      <section aria-labelledby={findingsId}>
        <div className="mb-3 flex min-h-9 flex-wrap items-center justify-between gap-2">
          <h2
            id={findingsId}
            className="flex items-center gap-2 text-base font-semibold text-ink-900"
          >
            Findings
            <span className="text-sm font-normal text-ink-500 tabular-nums">
              {findings.length}
              <span className="sr-only"> {findings.length === 1 ? 'finding' : 'findings'}</span>
            </span>
          </h2>
          {!finalised && findings.length > 0 && (
            <Button variant="secondary" onClick={addFinding}>
              <Plus size={16} aria-hidden="true" />
              Add finding
            </Button>
          )}
        </div>

        {finalised && findings.length === 0 ? (
          <p className="rounded-lg border border-dashed border-ink-300 bg-surface px-6 py-10 text-center text-sm text-ink-500">
            No findings: nothing was found.
          </p>
        ) : (
          <ol className="space-y-4">
            {findings.map((finding) => (
              <li key={finding.key}>
                <DeviationCard
                  spot
                  deviation={finding}
                  readOnly={finalised}
                  issue={findingErrors.get(finding.key)}
                  responsibles={responsibles}
                  categories={categories}
                  onGoToRow={noRow}
                  onUpdate={updateFinding}
                  onRemove={(target) =>
                    removalQuestion(target) ? setRemoving(target) : removeFinding(target)
                  }
                  onPhotosChange={updatePhotos}
                  onEditorDirtyChange={setEditorDirty}
                  followUp={followUps.data ? followUps.data.followUps[finding.key] : null}
                  logId={`${number} · ${finding.number}`}
                  followUpPending={pendingFollowUps.has(finding.key)}
                  onFollowUp={followUp}
                />
              </li>
            ))}
          </ol>
        )}

        {!finalised && (
          <>
            <button
              ref={addRef}
              type="button"
              onClick={addFinding}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-ink-400 px-4 py-5 text-sm font-medium text-ink-700 transition-colors hover:border-brand-500 hover:bg-brand-50 hover:text-brand-800"
            >
              <Plus size={16} aria-hidden="true" />
              Add finding
            </button>
            <p className="mt-4 max-w-prose text-xs text-ink-500">
              Each finding is a deviation of {machineName || 'the machine'}: it shows in the
              deviation log and on the dashboard, and is closed there when it is dealt with. A spot
              check with no findings can be finalised too.
            </p>
          </>
        )}
      </section>

      {removing && (
        <ConfirmDialog
          title={`Remove finding ${removing.number}?`}
          message={removalQuestion(removing) ?? ''}
          confirmLabel="Remove"
          onConfirm={() => {
            setRemoving(null);
            removeFinding(removing);
          }}
          onCancel={() => setRemoving(null)}
        />
      )}
      {dialog?.change === 'finalise' && (
        <StateChangeDialog
          title={`Finalise ${number}?`}
          description={
            <>
              {findingsText(findings.length)}. A finalised spot check is locked: nothing can be
              changed until an admin reopens it. What it found stays open in the deviation log until
              it is closed there.
            </>
          }
          confirmLabel="Finalise"
          workingLabel="Finalising…"
          issues={dialog.issues}
          noun={noun}
          run={() => change('finalise')}
          onGoTo={(issue) => {
            if (issue.target.kind !== 'extra') return;
            const field = document.getElementById(extraDescriptionId(issue.target.extraId));
            field?.focus({ preventScroll: true });
            field?.scrollIntoView({ block: 'center' });
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.change === 'reopen' && (
        <StateChangeDialog
          title={`Reopen ${number}?`}
          description="It can be edited again: findings can be added, changed and removed until it is finalised again."
          confirmLabel="Reopen"
          workingLabel="Reopening…"
          noun={noun}
          run={() => change('reopen')}
          onClose={() => setDialog(null)}
        />
      )}
      {confirmingDelete && (
        <DeleteInspectionDialog
          kind="spot"
          number={number}
          machine={machineName}
          finalised={finalised}
          busy={remove.isPending || deleted}
          error={remove.error}
          onDelete={deleteSpotCheck}
          onReload={reload.askReload}
          onClose={() => {
            setConfirmingDelete(false);
            // The menu item that opened it is gone with its menu: back to the menu's button.
            if (!deleted) {
              document.querySelector<HTMLElement>('[data-inspection-menu]')?.focus();
            }
          }}
        />
      )}
      {reload.dialog}
      <LeaveDialog guard={leaveGuard} conflict={conflict} noun={noun} />
    </div>
  );
}

/** A finding belongs to no row of a checklist: there is none to go to. */
function noRow() {}

function serverState({ state, finalisedAt, finalisedBy }: Inspection): ServerState {
  return { state, finalisedAt, finalisedBy };
}

/** The draft as the finalise rules see it: a spot check's, with nothing to tick off. */
function withSnapshot(inspection: Inspection, draft: InspectionDraftInput) {
  return {
    ...draft,
    kind: inspection.kind,
    front: { ...draft.front, modelCode: inspection.front.modelCode },
    templateSnapshot: inspection.templateSnapshot,
  };
}
