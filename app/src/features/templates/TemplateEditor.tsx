import {
  APP_NAME,
  finalInspectionTitle,
  GENERAL_LABEL,
  isGeneral,
  newQualityFront,
  qualityCheckTitle,
  sameTemplateContent,
  validateForPublish,
  type PublishIssue,
  type PublishRequest,
  type QualityFront,
  type Section,
  type Template,
  type TemplateDetail,
  type TemplateDraftInput,
} from '@modig/shared';
import { useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  Ellipsis,
  FileDown,
  GitCompareArrows,
  Printer,
  Redo2,
  Send,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { ActionMenu } from '../../components/ActionMenu';
import { BackLink } from '../../components/BackLink';
import { Breadcrumbs } from '../../components/Breadcrumbs';
import { Button, ButtonLink } from '../../components/Button';
import { Callout } from '../../components/Callout';
import { ApiRequestError, errorMessage } from '../../lib/api';
import { AutosaveAlerts } from '../../lib/autosave/AutosaveAlerts';
import { LeaveDialog } from '../../lib/autosave/LeaveDialog';
import { SaveStatus } from '../../lib/autosave/SaveStatus';
import { useAutosave } from '../../lib/autosave/useAutosave';
import { useLeaveGuard } from '../../lib/autosave/useLeaveGuard';
import { useReload } from '../../lib/autosave/useReload';
import { useUploadTracking } from '../../lib/autosave/useUploadTracking';
import { canRedo, canUndo, historyKey } from '../../lib/history';
import { useAccess } from '../../lib/useMe';
import { usePersonName } from '../../lib/usePeople';
import { modelName, useSettings } from '../../lib/useSettings';
import { useScrollPaddingBelow } from '../../lib/useScrollPaddingBelow';
import { AssemblySettingsCard } from '../assembly/AssemblySettingsCard';
import { compareHref } from '../compare/links';
import { downloadAssembly } from '../assembly/transfer';
import { templatePrintHref } from '../print/links';
import { PublishRequestBanner } from '../publishRequests/PublishRequestBanner';
import {
  refreshPublishRequests,
  requestPublish,
  withdrawPublishRequest,
} from '../publishRequests/queries';
import { SendBackDialog } from '../publishRequests/SendBackDialog';
import { QUALITY_NAME_ID, QualityFrontCard } from '../qualityChecks/QualityFrontCard';
import { downloadQualityCheck } from '../qualityChecks/transfer';
import { Badge } from './Badge';
import { ChecklistHeading } from './ChecklistHeading';
import { FINAL_NAME_ID, FinalFrontCard } from './FinalFrontCard';
import { DeleteTemplateDialog } from './DeleteTemplateDialog';
import {
  changedPlace,
  recordDraft,
  startDraftHistory,
  stepDraft,
  type ChangedPlace,
  type DraftHistory,
} from './draftHistory';
import { TemplateDocument } from './document/TemplateDocument';
import type { TemplatesPageState } from './listView';
import { MachineHeader } from './MachineHeader';
import { MachineTemplateTiles } from './MachineTemplateTiles';
import { PublishDialog, type FlushResult } from './PublishDialog';
import {
  assemblyHref,
  assemblyInstructionsOf,
  finalInspectionHref,
  finalInspectionsHref,
  finalInspectionsOf,
  instructionHolder,
  templateAssemblyHref,
  templateOverviewHref,
  fetchTemplate,
  machineTemplates,
  publishDraft,
  qualityCheckHref,
  qualityChecksHref,
  qualityChecksOf,
  saveDraft,
  templateKeys,
  templateLookupHref,
  useDeleteTemplate,
  useTemplates,
  type LoadedTemplate,
} from './queries';
import { RevisionHistory } from './RevisionHistory';
import { TabIntro } from './TabIntro';
import { TEMPLATE_NAME_ID, TemplateSettingsCard } from './TemplateSettingsCard';
import { downloadTemplate } from './transfer';

type Props = {
  /** Read once, when the editor opens; from then on the editor's own state is the truth. */
  loaded: LoadedTemplate;
  /** Loads the draft again and reopens the editor on it; false if loading failed. */
  onReload: () => Promise<boolean>;
};

/** What the server owns and tells us after each save or publish. */
type ServerState = {
  /** The revision the draft will be published as. */
  revision: number;
  hasUnpublishedChanges: boolean;
  revisions: TemplateDetail['revisions'];
  /** A contributor's request to publish the draft: waiting for an admin, or sent back. */
  publishRequest: PublishRequest | undefined;
};

const NO_ISSUES: PublishIssue[] = [];

/**
 * The editor of everything kept under a machine template, and of the template itself.
 *
 * A final inspection, a quality check and an assembly instruction are documents of one shape and
 * get one page: breadcrumbs back to their tab, the title with its revision badges and Publish,
 * the front page beside the revision history, then the checklist (or tasks), all edited in place
 * and autosaved to the draft; Publish freezes it as a revision (brief §5.2).
 *
 * Publishing is the admins'. A contributor writes the draft the same way and has Request publish
 * where an admin has Publish: the request waits on the document until an admin publishes the
 * draft or sends the request back with a comment.
 *
 * The machine template's own page (its Overview) has none of that: a machine template is the
 * holder of those documents, with a name, a model and a picture that are saved as they are
 * changed. Nothing is published there and it needs nothing under it.
 */
export function TemplateEditor({ loaded, onReload }: Props) {
  const id = loaded.detail.draft.id;
  const { kind, parentId } = loaded.detail.draft;
  const quality = kind === 'quality';
  const assembly = kind === 'assembly';
  /** The landing page of a machine template: its settings; it has no checklist. */
  const overview = kind === 'machine';
  /** What this is called in the dialogs and menus. */
  const noun = assembly
    ? 'assembly instruction'
    : quality
      ? 'quality check'
      : overview
        ? 'template'
        : 'final inspection';
  const queryClient = useQueryClient();
  const settings = useSettings();
  const templates = useTemplates();
  const { isAdmin } = useAccess();
  const personName = usePersonName();

  const [draft, setDraft] = useState<TemplateDraftInput>(() => draftInput(loaded.detail.draft));
  // The latest draft, for event handlers that run before React re-renders.
  const draftRef = useRef(draft);
  const [server, setServer] = useState<ServerState>(() => serverState(loaded.detail));

  // The list (badges, dates) is refetched when it is next shown. Refetching it now would cost a
  // request per autosave, because this page watches it too (for the models already taken).
  const markListStale = () =>
    void queryClient.invalidateQueries({ queryKey: templateKeys.list, refetchType: 'none' });

  const [saver, saveState] = useAutosave<TemplateDraftInput>({
    etag: loaded.etag,
    save: async (input, ifMatch) => {
      const saved = await saveDraft(id, input, ifMatch);
      // Only what the server owns is taken over: the user may have typed on since this was sent.
      setServer((current) => ({
        ...current,
        revision: saved.data.draft.revision,
        hasUnpublishedChanges: saved.data.hasUnpublishedChanges,
      }));
      markListStale();
      return saved.etag;
    },
    // After saves that failed on the way, a 412 may be our own doing: was one of them stored?
    reconcile: async () => {
      const { detail, etag } = await fetchTemplate(id);
      setServer((current) => ({
        ...current,
        revision: detail.draft.revision,
        hasUnpublishedChanges: detail.hasUnpublishedChanges,
      }));
      return { etag, value: draftInput(detail.draft) };
    },
    equals: sameTemplateContent,
  });

  // A cover photo that is still uploading counts as unsaved.
  const { uploading, trackUpload, saveAll } = useUploadTracking(saver);
  const dirty = saveState.status !== 'saved' || uploading;
  // An open guide editor with changes: leaving asks first, saving can't keep them.
  const [editorDirty, setEditorDirty] = useState(false);
  // Once deleted, there is nothing left to save: the editor just goes.
  const [deleted, setDeleted] = useState(false);
  const leaveGuard = useLeaveGuard(dirty && !deleted, saveAll, editorDirty && !deleted);
  const reload = useReload(dirty, onReload);

  // Every change is a step to undo and redo (Ctrl+Z, Ctrl+Y or the header's buttons), typing on
  // in the same field one step until a pause. Kept in a ref, as the draft: handlers record into
  // it before React re-renders; `steps` re-renders the buttons.
  const historyRef = useRef<DraftHistory | null>(null);
  historyRef.current ??= startDraftHistory(draft);
  const [steps, setSteps] = useState({ undo: false, redo: false });
  // Where the last undo or redo changed the checklist, brought into view once it is drawn.
  const [revealed, setRevealed] = useState<{ place: ChangedPlace } | null>(null);

  /** The draft as shown and saved from now on. */
  const apply = useCallback(
    (next: TemplateDraftInput, history: DraftHistory) => {
      historyRef.current = history;
      draftRef.current = next;
      setDraft(next);
      setSteps({ undo: canUndo(history.history), redo: canRedo(history.history) });
      saver.change(next);
    },
    [saver],
  );

  const update = useCallback(
    (patch: Partial<TemplateDraftInput>) => {
      const next = { ...draftRef.current, ...patch };
      apply(next, recordDraft(historyRef.current!, next, Date.now()));
    },
    [apply],
  );

  const step = useCallback(
    (direction: 'undo' | 'redo') => {
      const before = historyRef.current!;
      const after = stepDraft(before, direction);
      if (after === before) return;
      apply(after.history.present, after);
      const place = changedPlace(before.history.present, after.history.present);
      if (place) setRevealed({ place });
    },
    [apply],
  );

  // Ctrl+Z and Ctrl+Y anywhere on the page, in its text fields too: the draft's own steps, not a
  // field's (which would leave the draft's history out of step). A dialog (a guide, a photo,
  // Publish) keeps its keys.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const direction = historyKey(event);
      if (!direction || event.defaultPrevented) return;
      if (event.target instanceof Element && event.target.closest('dialog, [role="dialog"]')) {
        return;
      }
      event.preventDefault();
      step(direction);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [step]);

  useEffect(() => {
    if (!revealed) return;
    const { place } = revealed;
    const selector =
      place.kind === 'row'
        ? `[data-item-text="${CSS.escape(place.itemId)}"]`
        : `[data-section-title="${CSS.escape(place.sectionId)}"]`;
    // Into view, without taking the focus from where the user is.
    document.querySelector(selector)?.scrollIntoView({ block: 'nearest' });
  }, [revealed]);
  const updateSections = useCallback((sections: Section[]) => update({ sections }), [update]);
  // A quality check's template name follows its front page's name, so lists show its title.
  const updateFront = useCallback(
    (patch: Partial<QualityFront>) => {
      const front = { ...(draftRef.current.quality ?? newQualityFront(EMPTY_TITLE)), ...patch };
      update({ quality: front, name: qualityCheckTitle(front) });
    },
    [update],
  );

  // After a publish attempt with problems, they stay highlighted (and update) until published.
  const [checking, setChecking] = useState(false);
  const issueKey = checking ? JSON.stringify(validateForPublish({ ...draft, kind })) : '';
  // Same problems → same array, so the checklist's memoised rows don't re-render per keystroke.
  const issues = useMemo(
    () => (issueKey ? (JSON.parse(issueKey) as PublishIssue[]) : NO_ISSUES),
    [issueKey],
  );
  // The name publishing needs: a final inspection's, an instruction's, or a quality check's,
  // which its title follows.
  const nameBlank = quality ? !draft.quality?.name.trim() : !overview && !draft.name.trim();

  const [publishing, setPublishing] = useState<PublishIssue[] | null>(null);
  const [publishConflict, setPublishConflict] = useState(false);
  const [published, setPublished] = useState<number | null>(null);
  // A contributor's request to publish: just sent, being sent back by an admin, being withdrawn.
  const [requested, setRequested] = useState(false);
  const [sendingBack, setSendingBack] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const request = server.publishRequest;
  const waiting = request?.status === 'pending';
  const titleRef = useRef<HTMLHeadingElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  // Whatever is scrolled into view (the focus moving between rows, jump links) stops below the
  // header while it sticks, and below the tablet top bar. Measured, as the header's height
  // changes with the window and a name that wraps.
  const headerRef = useRef<HTMLElement>(null);
  useScrollPaddingBelow(headerRef);

  // A publish leaves nothing new to publish, so the Publish button is disabled under the keyboard
  // focus: the "Published" notice takes the focus instead.
  useEffect(() => {
    if (published !== null || requested) noticeRef.current?.focus();
  }, [published, requested]);

  const conflict = saveState.status === 'conflict' || publishConflict;
  const unpublished = dirty || server.hasUnpublishedChanges;
  const latestRevision = server.revisions[0]?.revision ?? null;

  function openPublish() {
    const found = validateForPublish({ ...draftRef.current, kind });
    if (found.length > 0) setChecking(true);
    setPublished(null);
    setRequested(false);
    setRequestError(null);
    setPublishing(found);
  }

  async function flushForPublish(): Promise<FlushResult> {
    if (await saveAll()) return { status: 'saved' };
    const state = saver.getState();
    if (state.status === 'conflict') return { status: 'conflict' };
    return { status: 'failed', message: state.status === 'error' ? state.message : null };
  }

  async function publish(changeNote: string) {
    const revision = server.revision;
    const { detail, etag } = await publishDraft(id, saver.etag(), changeNote).then(
      ({ data, etag: draftEtag }) => ({ detail: data, etag: draftEtag }),
      (failure: unknown) => publishedAnyway(failure, revision),
    );
    // The draft continues under a new ETag. Take it over only if that draft is still exactly what
    // we have: if someone saved between the publish's writes, the next autosave must hit the
    // conflict instead of overwriting their work.
    if (sameTemplateContent(detail.draft, draftRef.current)) saver.setEtag(etag);
    setServer(serverState(detail));
    setChecking(false);
    setPublished(detail.revisions[0]?.revision ?? null);
    markListStale();
    // A request it answered is gone with it.
    void refreshPublishRequests(queryClient);
  }

  /** A contributor's Publish: asks an admin to publish the saved draft. */
  async function askToPublish(changeNote: string) {
    const sent = await requestPublish(id, saver.etag(), changeNote);
    setServer((current) => ({ ...current, publishRequest: sent }));
    setChecking(false);
    setRequested(true);
    void refreshPublishRequests(queryClient);
  }

  /** Withdraws the waiting request, or puts away one that was sent back. */
  async function withdrawRequest() {
    setRequestError(null);
    setRequested(false);
    setWithdrawing(true);
    try {
      await withdrawPublishRequest(id);
      setServer((current) => ({ ...current, publishRequest: undefined }));
      void refreshPublishRequests(queryClient);
    } catch (failure) {
      setRequestError(errorMessage(failure));
    } finally {
      setWithdrawing(false);
    }
  }

  /**
   * A publish whose answer was lost (network, timeout, 5xx) may have gone through, and trying again
   * would then get a 412 that blames someone else. So check: if revision N now exists and the draft
   * is still exactly ours, it did. Otherwise the original failure stands.
   */
  async function publishedAnyway(failure: unknown, revision: number): Promise<LoadedTemplate> {
    const refused =
      failure instanceof ApiRequestError && failure.status < 500 && failure.status !== 412;
    if (refused) throw failure;
    const current = await fetchTemplate(id).catch(() => null);
    const latest = current?.detail.revisions[0]?.revision;
    if (
      current &&
      latest === revision &&
      sameTemplateContent(current.detail.draft, draftRef.current)
    ) {
      return current;
    }
    throw failure;
  }

  // One machine template per model: the models the others have can't be picked here.
  const takenModels = useMemo(
    () =>
      new Set(
        machineTemplates(templates.data ?? [])
          .filter((template) => template.id !== id)
          .flatMap((template) => (template.modelCode ? [template.modelCode] : [])),
      ),
    [templates.data, id],
  );
  const title = quality
    ? qualityCheckTitle(draft.quality ?? newQualityFront(EMPTY_TITLE)) || 'Untitled quality check'
    : assembly
      ? draft.name.trim() || 'Untitled assembly instruction'
      : overview
        ? draft.name.trim() || 'Untitled template'
        : draft.name.trim()
          ? finalInspectionTitle(draft.name)
          : 'Untitled final inspection';
  const machine = templates.data?.find((template) => template.id === parentId);
  // An assembly instruction is kept under its model's machine template, or its general card.
  const machineTemplate = assembly
    ? instructionHolder(templates.data ?? [], loaded.detail.draft)
    : undefined;
  // What the template it is under is called: its model, or a general card's own name.
  const machineName = isGeneral(loaded.detail.draft)
    ? (overview ? draft.name : (machineTemplate ?? machine)?.name)?.trim() || GENERAL_LABEL
    : modelName(settings.data?.machineModels, machine?.modelCode ?? draft.modelCode);
  // Deleting a machine template deletes its final inspections and quality checks too, and leaves
  // its model's assembly instructions without one: the dialog says so.
  const qualityChecks = useMemo(
    () => (overview ? qualityChecksOf(templates.data ?? [], id) : []),
    [overview, templates.data, id],
  );
  const finalInspections = useMemo(
    () => (overview ? finalInspectionsOf(templates.data ?? [], id) : []),
    [overview, templates.data, id],
  );
  // A model's instructions are kept without a template; a general card's go with it.
  const instructions = useMemo(
    () =>
      overview
        ? assemblyInstructionsOf(templates.data ?? [], {
            id,
            modelCode: loaded.detail.draft.modelCode,
          })
        : [],
    [overview, templates.data, id, loaded.detail.draft.modelCode],
  );
  const card = isGeneral(loaded.detail.draft);

  const navigate = useNavigate();
  const remove = useDeleteTemplate(id);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  // How many documents went with it, counted before the list is loaded again without them.
  const deletedWith = useRef({ qualityChecks: 0, finalInspections: 0, instructions: 0 });

  function deleteTemplate() {
    deletedWith.current = {
      qualityChecks: qualityChecks.length,
      finalInspections: finalInspections.length,
      instructions: card ? instructions.length : 0,
    };
    remove.mutate(
      // Whatever is unsaved is saved first, so the delete names the draft's latest version (a
      // failed save leaves the ETag of the last one that worked; a conflict refuses the delete).
      async () => {
        await saveAll();
        return saver.etag();
      },
      {
        onSuccess: () => {
          saver.dispose();
          setDeleted(true);
        },
      },
    );
  }

  // After the render that let go of the leave guard. A document goes back to its tab under its
  // machine template (Final inspections, Quality checks, Assembly), a machine template to the
  // list.
  useEffect(() => {
    if (!deleted) return;
    const went = deletedWith.current;
    const state: TemplatesPageState = {
      deleted: draftRef.current.name.trim(),
      ...(went.qualityChecks > 0 && { qualityChecks: went.qualityChecks }),
      ...(went.finalInspections > 0 && { finalInspections: went.finalInspections }),
      ...(went.instructions > 0 && { instructions: went.instructions }),
    };
    const back = assembly
      ? machineTemplate
        ? templateAssemblyHref(machineTemplate.id)
        : '/assembly'
      : quality && parentId
        ? qualityChecksHref(parentId)
        : kind === 'final' && parentId
          ? finalInspectionsHref(parentId)
          : '/templates';
    void navigate(back, { replace: true, state });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- where to go is read when it is deleted
  }, [deleted, navigate, quality, assembly, kind, parentId]);

  function exportJson() {
    if (quality) return downloadQualityCheck(draftRef.current, machineName);
    if (assembly) return downloadAssembly(draftRef.current, machineName);
    const model = settings.data?.machineModels.find(
      (candidate) => candidate.code === draftRef.current.modelCode,
    );
    downloadTemplate(draftRef.current, model?.name);
  }

  const historyButtons = (
    <div role="group" aria-label="History" className="flex items-center gap-1">
      <StepButton
        label="Undo"
        shortcut="Ctrl+Z"
        inactive={!steps.undo}
        onClick={() => step('undo')}
      >
        <Undo2 size={16} aria-hidden="true" />
      </StepButton>
      <StepButton
        label="Redo"
        shortcut="Ctrl+Y"
        inactive={!steps.redo}
        onClick={() => step('redo')}
      >
        <Redo2 size={16} aria-hidden="true" />
      </StepButton>
    </div>
  );
  // A document is exported and deleted from its own page: a final inspection, a quality check
  // and an assembly instruction alike. A machine template is deleted from its landing page, with
  // the final inspections and quality checks kept under it.
  const deleteItem = {
    label: assembly
      ? 'Delete instruction'
      : quality
        ? 'Delete quality check'
        : overview
          ? 'Delete template'
          : 'Delete final inspection',
    icon: Trash2,
    danger: true,
    onSelect: () => {
      remove.reset();
      setConfirmingDelete(true);
    },
  };
  // The draft as shown, unsaved changes included.
  const exportItem = { label: 'Export JSON', icon: FileDown, onSelect: exportJson };
  // The draft beside the latest revision, once there is one to compare with.
  const compare = latestRevision !== null ? compareHref(id, latestRevision, 'draft') : undefined;
  const compareItem = {
    label: 'Compare versions',
    icon: GitCompareArrows,
    onSelect: () => void navigate(compareHref(id)),
  };
  // Deleting is the admins'.
  const documentItems = [exportItem, compareItem, ...(isAdmin ? [deleteItem] : [])];
  const actionMenu = (
    <ActionMenu
      label={ACTIONS_LABELS[kind]}
      triggerData={{ 'data-template-menu': '' }}
      trigger={
        <>
          <Ellipsis size={16} aria-hidden="true" />
          <span className="sr-only">{ACTIONS_LABELS[kind]}</span>
        </>
      }
      items={overview ? [deleteItem] : documentItems}
    />
  );

  return (
    <div>
      <title>{`${overview ? `${machineName} – template` : title} · ${APP_NAME}`}</title>
      {overview ? (
        <MachineHeader
          templateId={id}
          modelCode={draft.modelCode}
          name={draft.name}
          coverImageId={draft.coverImageId}
          tab="overview"
        />
      ) : quality && parentId ? (
        <Breadcrumbs
          items={[
            { to: '/templates', label: 'Templates' },
            { to: templateOverviewHref(parentId), label: machineName },
            { to: qualityChecksHref(parentId), label: 'Quality checks' },
          ]}
        />
      ) : assembly ? (
        machineTemplate ? (
          <Breadcrumbs
            items={[
              { to: '/templates', label: 'Templates' },
              { to: templateOverviewHref(machineTemplate.id), label: machineName },
              { to: templateAssemblyHref(machineTemplate.id), label: 'Assembly' },
            ]}
          />
        ) : (
          <BackLink to="/templates" label="Templates" />
        )
      ) : parentId ? (
        <Breadcrumbs
          items={[
            { to: '/templates', label: 'Templates' },
            { to: templateOverviewHref(parentId), label: machineName },
            { to: finalInspectionsHref(parentId), label: 'Final inspections' },
          ]}
        />
      ) : (
        <BackLink to="/templates" label="Templates" />
      )}

      {overview ? (
        // A tab's intro line, as on the template's other tabs: nothing is published here, so
        // there is a save status and Undo where a document has its revision and Publish.
        <TabIntro
          actions={
            <>
              <SaveStatus
                state={saveState}
                conflict={false}
                onRetry={() => void saver.flush()}
                onReload={reload.askReload}
              />
              {historyButtons}
              {actionMenu}
            </>
          }
        >
          {card
            ? 'The name and picture shared by everything kept under this card.'
            : 'The name, machine model and picture shared by everything kept under this template.'}{' '}
          Changes are saved as you make them: nothing here is published.
        </TabIntro>
      ) : (
        /*
          Sticky where it leaves room to work, as the inspection's header. On a phone, upright or on
          its side, it takes several lines (a third of the screen, more with the keyboard open), so
          it scrolls away there.
        */
        <header
          ref={headerRef}
          className="top-14 z-20 mt-2 flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-ink-200 bg-canvas py-3 lg:top-0 sm:[@media(min-height:40rem)]:sticky"
        >
          {/* At least 20rem beside the buttons, or it takes a line of its own above them: a long
              name then wraps instead of being cut to "Final inspection – RigiMill …". */}
          <div className="min-w-0 flex-1 basis-80">
            {/* Focusable from script: it takes the focus when the "Published" notice is dismissed. */}
            <h1
              ref={titleRef}
              tabIndex={-1}
              className="line-clamp-2 text-xl font-semibold tracking-tight wrap-break-word text-ink-900 outline-none"
            >
              {title}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <Badge>Draft · Rev {server.revision}</Badge>
              {latestRevision === null ? (
                <Badge>Not published</Badge>
              ) : (
                <Badge tone="ok">Published Rev {latestRevision}</Badge>
              )}
              {unpublished && <Badge tone="brand">Unpublished changes</Badge>}
              {waiting && <Badge tone="brand">Waiting for sign-off</Badge>}
              {request?.status === 'returned' && <Badge tone="nok">Sent back</Badge>}
            </div>
          </div>
          {/* The buttons stay together; when they don't fit beside the save status (a phone, a
              long status), they wrap below it as one group instead of running off the screen. */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <SaveStatus
              state={saveState}
              conflict={publishConflict}
              onRetry={() => void saver.flush()}
              onReload={reload.askReload}
            />
            <div className="flex items-center gap-2">
              {historyButtons}
              {/* An assembly instruction is read on a screen: the latest revision as everyone
                  sees it, once there is one. */}
              {assembly && latestRevision !== null && (
                <ButtonLink variant="secondary" to={assemblyHref(id)} className="max-sm:px-2.5">
                  <BookOpen size={16} aria-hidden="true" />
                  <span className="max-sm:sr-only">Read view</span>
                </ButtonLink>
              )}
              {/* The draft as it prints (a quality check's as its instructions, an assembly
                  instruction with the tasks to print chosen there); leaving the editor saves
                  first, like any link. On a phone just the printer, so the header keeps to one
                  row of buttons. Spaced as the inspection's header buttons. */}
              <ButtonLink variant="secondary" to={templatePrintHref(id)} className="max-sm:px-2.5">
                <Printer size={16} aria-hidden="true" />
                <span className="max-sm:sr-only">
                  {quality ? 'Print instructions' : 'Print preview'}
                </span>
              </ButtonLink>
              {/* Nothing to publish when the draft equals the latest revision (the badges say so).
                  A contributor asks for it; once asked, the request follows the draft. */}
              {isAdmin ? (
                <Button onClick={openPublish} disabled={!unpublished || conflict}>
                  <Upload size={16} aria-hidden="true" />
                  Publish
                </Button>
              ) : (
                <Button onClick={openPublish} disabled={!unpublished || conflict || waiting}>
                  <Send size={16} aria-hidden="true" />
                  Request publish
                </Button>
              )}
              {actionMenu}
            </div>
          </div>
        </header>
      )}

      <div className="mt-6 space-y-3 empty:hidden">
        <AutosaveAlerts
          conflict={conflict}
          dirty={dirty}
          state={saveState}
          reloadFailed={reload.failed}
          onReload={reload.askReload}
        />
        {request && !overview && (
          <PublishRequestBanner
            request={request}
            revision={server.revision}
            compareHref={compare}
            onPublish={isAdmin && unpublished && !conflict ? openPublish : undefined}
            onSendBack={isAdmin ? () => setSendingBack(true) : undefined}
            onWithdraw={() => void withdrawRequest()}
            busy={withdrawing}
          />
        )}
        {requestError && (
          <Callout tone="error" role="alert" onDismiss={() => setRequestError(null)}>
            That did not work. {requestError}
          </Callout>
        )}
        {checking && issues.length > 0 && (
          <Callout
            tone="error"
            role="status"
            actions={
              <Button variant="secondary" onClick={openPublish}>
                Show problems
              </Button>
            }
          >
            {issues.length === 1 ? 'One problem' : `${issues.length} problems`} to fix before
            {isAdmin ? ' publishing' : ' asking to publish'}. They are marked in red.
          </Callout>
        )}
        {published !== null && (
          <div ref={noticeRef} tabIndex={-1} className="outline-none">
            <Callout
              tone="success"
              role="status"
              onDismiss={() => {
                setPublished(null);
                // Not the Publish button: it is disabled until there is something new.
                titleRef.current?.focus();
              }}
            >
              <strong className="font-semibold">Published revision {published}.</strong>
              {assembly
                ? ' Everyone reads it from now on.'
                : quality
                  ? ' Inspectors see it from now on.'
                  : ' Machines get it as their final inspection from now on.'}
            </Callout>
          </div>
        )}
        {requested && waiting && (
          <div ref={noticeRef} tabIndex={-1} className="outline-none">
            <Callout
              tone="success"
              role="status"
              onDismiss={() => {
                setRequested(false);
                titleRef.current?.focus();
              }}
            >
              <strong className="font-semibold">Sent for sign-off.</strong> Nothing changes for
              anyone until an admin publishes it.
            </Callout>
          </div>
        )}
      </div>

      {/* One shrinkable column below xl: an implicit one would grow to the longest unbroken
          line (a revision's date and author), wider than a phone. */}
      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_19rem]">
        {quality ? (
          <QualityFrontCard
            front={draft.quality ?? newQualityFront(EMPTY_TITLE)}
            revision={server.revision}
            departments={settings.data?.responsibles}
            nameError={checking && nameBlank ? 'The quality check needs a name.' : undefined}
            onChange={updateFront}
          />
        ) : assembly ? (
          <AssemblySettingsCard
            name={draft.name}
            modelName={machineName}
            modelCode={draft.modelCode}
            revision={server.revision}
            sections={draft.sections}
            nameError={checking && nameBlank ? 'The assembly instruction needs a name.' : undefined}
            onChange={update}
          />
        ) : overview ? (
          <TemplateSettingsCard
            name={draft.name}
            modelCode={draft.modelCode}
            coverImageId={draft.coverImageId}
            models={settings.data?.machineModels}
            takenModels={takenModels}
            onChange={update}
            onUpload={trackUpload}
          />
        ) : (
          <FinalFrontCard
            templateId={parentId}
            name={draft.name}
            modelName={machineName}
            coverImageId={machine?.coverImageId ?? draft.coverImageId}
            revision={server.revision}
            nameError={checking && nameBlank ? 'The final inspection needs a name.' : undefined}
            onChange={update}
          />
        )}
        {overview ? (
          <MachineTemplateTiles templateId={id} modelCode={draft.modelCode} />
        ) : (
          <RevisionHistory
            basePath={
              assembly
                ? assemblyHref(id)
                : quality && parentId
                  ? qualityCheckHref(parentId, id)
                  : parentId
                    ? finalInspectionHref(parentId, id)
                    : templateLookupHref(id)
            }
            revisions={server.revisions}
            compareHref={server.revisions.length > 0 ? compareHref(id) : undefined}
            emptyText={
              assembly
                ? 'Not published yet. Publishing creates revision 1, which everyone can then read.'
                : quality
                  ? 'Not published yet. Publishing creates revision 1.'
                  : 'Not published yet. Publishing creates revision 1, which machines then get as their final inspection.'
            }
          />
        )}
      </div>

      {kind !== 'machine' && (
        <section aria-labelledby="checklist-title" className="mt-10">
          <ChecklistHeading
            id="checklist-title"
            sections={draft.sections}
            withTime={quality}
            assembly={assembly}
          />
          <TemplateDocument
            sections={draft.sections}
            onChange={updateSections}
            issues={issues}
            onEditorDirtyChange={setEditorDirty}
            variant={kind}
          />
        </section>
      )}

      {publishing && (
        <PublishDialog
          mode={isAdmin ? 'publish' : 'request'}
          // An admin starts from the note the contributor suggested.
          initialNote={isAdmin && waiting ? (request?.changeNote ?? '') : ''}
          revision={server.revision}
          issues={publishing}
          nameBlank={nameBlank}
          nameFieldId={quality ? QUALITY_NAME_ID : assembly ? TEMPLATE_NAME_ID : FINAL_NAME_ID}
          description={
            quality || assembly
              ? 'A published revision can’t be changed: later edits go into the next one.'
              : 'Machines made from now on get this revision as their final inspection. A published revision can’t be changed: later edits go into the next one.'
          }
          flush={flushForPublish}
          publish={isAdmin ? publish : askToPublish}
          onIssues={() => setChecking(true)}
          onConflict={() => setPublishConflict(true)}
          onClose={() => setPublishing(null)}
        />
      )}
      {confirmingDelete && (
        <DeleteTemplateDialog
          name={title}
          kind={kind}
          finalInspections={finalInspections.map((inspection) =>
            finalInspectionTitle(inspection.name),
          )}
          qualityChecks={qualityChecks.map((check) => check.name || 'Untitled quality check')}
          instructions={card ? 0 : instructions.length}
          cardInstructions={
            card
              ? instructions.map(
                  (instruction) => instruction.name || 'Untitled assembly instruction',
                )
              : []
          }
          revisions={server.revisions.length}
          busy={remove.isPending || deleted}
          error={remove.error}
          onDelete={deleteTemplate}
          onClose={() => {
            setConfirmingDelete(false);
            // The menu item that opened it is gone with its menu: back to the menu's button.
            if (!deleted) {
              document.querySelector<HTMLElement>('[data-template-menu]')?.focus();
            }
          }}
        />
      )}
      {sendingBack && request && (
        <SendBackDialog
          templateId={id}
          requester={personName(request.requestedBy)}
          onSent={(returned) => {
            setServer((current) => ({ ...current, publishRequest: returned }));
            void refreshPublishRequests(queryClient);
          }}
          onClose={() => setSendingBack(false)}
        />
      )}
      {reload.dialog}
      <LeaveDialog guard={leaveGuard} conflict={conflict} noun={noun} />
    </div>
  );
}

const ACTIONS_LABELS = {
  machine: 'Template actions',
  final: 'Final inspection actions',
  quality: 'Quality check actions',
  assembly: 'Instruction actions',
} as const;

/**
 * Undo or Redo: an icon button with its shortcut in the tooltip. `inactive` (aria-disabled, not
 * disabled) when there is no step, as the photo editor's: a disabled button would drop the focus
 * when its last step is taken.
 */
function StepButton({
  label,
  shortcut,
  inactive,
  onClick,
  children,
}: {
  label: string;
  shortcut: string;
  inactive: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      variant="secondary"
      aria-label={label}
      aria-keyshortcuts={shortcut.replace('Ctrl', 'Control')}
      aria-disabled={inactive || undefined}
      title={`${label} (${shortcut})`}
      onClick={inactive ? undefined : onClick}
      className="px-2.5 aria-disabled:cursor-default aria-disabled:opacity-50"
    >
      {children}
    </Button>
  );
}

/** The fields a client may send (brief §8 PUT body); the rest of the draft belongs to the server. */
function draftInput({
  name,
  modelCode,
  coverImageId,
  quality,
  sections,
}: Template): TemplateDraftInput {
  return { name, modelCode, coverImageId, ...(quality && { quality }), sections };
}

const EMPTY_TITLE = { name: '' };

function serverState(detail: TemplateDetail): ServerState {
  return {
    revision: detail.draft.revision,
    hasUnpublishedChanges: detail.hasUnpublishedChanges,
    revisions: detail.revisions,
    publishRequest: detail.publishRequest,
  };
}
