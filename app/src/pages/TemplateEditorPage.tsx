import { APP_NAME, GENERAL_LABEL, isGeneral } from '@modig/shared';
import { useState } from 'react';
import { Navigate, useParams } from 'react-router';
import { LoadError, PageLoading } from '../components/PageStates';
import { PhotoFrame } from '../components/PhotoField';
import { Detail } from '../features/templates/FrontPage';
import { MachineHeader } from '../features/templates/MachineHeader';
import { MachineTemplateTiles } from '../features/templates/MachineTemplateTiles';
import {
  machineTemplateFor,
  templateHref,
  templateOverviewHref,
  useTemplateDetail,
  useTemplates,
} from '../features/templates/queries';
import { TabIntro } from '../features/templates/TabIntro';
import { TemplateEditor } from '../features/templates/TemplateEditor';
import { TemplateNotFound } from '../features/templates/TemplateNotFound';
import { errorMessage, isMissing } from '../lib/api';
import { useLoadedAfresh } from '../lib/useLoadedAfresh';
import { useAccess } from '../lib/useMe';
import { holderName, useSettings } from '../lib/useSettings';

/**
 * /templates/:id/overview — a machine template's landing page: admins edit its name, model and
 * picture, which are in effect as they are saved; everyone else sees them. What it holds is on
 * its other tabs.
 */
export function TemplateEditorPage() {
  const { id = '' } = useParams();
  const { isAdmin } = useAccess();
  return isAdmin ? <DraftEditor id={id} kind="machine" /> : <Overview id={id} />;
}

/**
 * /templates/:id — where anything under Templates is found by its id alone: a machine template's
 * landing page, a final inspection, a quality check or an assembly instruction. It is the address
 * a final inspection had when it and its machine template were one document (the final inspection
 * kept the id), so older links and bookmarks still open the checklist.
 */
export function TemplateLookupPage() {
  const { id = '' } = useParams();
  const templates = useTemplates();
  if (templates.isPending) return <PageLoading label="Loading the template…" />;
  if (templates.isError) {
    return (
      <LoadError
        title="We couldn't load the template"
        message={errorMessage(templates.error)}
        onRetry={() => void templates.refetch()}
        retrying={templates.isFetching}
      />
    );
  }
  const found = templates.data.find((template) => template.id === id);
  if (!found) return <TemplateNotFound />;
  return <Navigate to={templateHref(found)} replace />;
}

/**
 * The editor of a template's draft (contributors and admins; a machine template's, admins), once
 * loaded. `kind` is what the address is for: a machine template, or a final inspection or a
 * quality check under its machine template (`parentId`). Anything else is sent to its own address.
 */
export function DraftEditor({
  id,
  kind,
  parentId,
}: {
  id: string;
  kind: 'machine' | 'final' | 'quality' | 'assembly';
  parentId?: string;
}) {
  const query = useTemplateDetail(id);
  const afresh = useLoadedAfresh(id, query);
  // Bumped by Reload, so the editor starts over from the freshly loaded draft.
  const [opened, setOpened] = useState(0);

  // Once open, the editor stays even if a background refetch fails: it may hold unsaved work.
  if (query.data && afresh) {
    const { draft } = query.data.detail;
    const under = kind === 'final' || kind === 'quality';
    if (kind === 'machine' && draft.kind === 'final' && draft.parentId) {
      // A final inspection's id, from when it and its machine template were one.
      return <Navigate to={templateOverviewHref(draft.parentId)} replace />;
    }
    if (draft.kind !== kind || (under && draft.parentId !== parentId)) {
      return <Navigate to={templateHref(draft)} replace />;
    }
    return (
      <TemplateEditor
        key={`${id}:${opened}`}
        loaded={query.data}
        onReload={async () => {
          const result = await query.refetch();
          if (result.isError) return false;
          setOpened((count) => count + 1);
          return true;
        }}
      />
    );
  }
  const noun = NOUNS[kind];
  if (query.isPending || (query.data && !query.isError)) {
    return <PageLoading label={`Loading the ${noun}…`} />;
  }
  if (isMissing(query.error)) return <TemplateNotFound what={noun} />;
  return (
    <LoadError
      title={`We couldn't load the ${noun}`}
      message={errorMessage(query.error)}
      onRetry={() => void query.refetch()}
      retrying={query.isFetching}
    />
  );
}

const NOUNS = {
  machine: 'template',
  final: 'final inspection',
  quality: 'quality check',
  assembly: 'assembly instruction',
} as const;

/** The landing page, read-only: what the machine template is and what it holds. */
function Overview({ id }: { id: string }) {
  const templates = useTemplates();
  const settings = useSettings();
  if (templates.isError) {
    return (
      <LoadError
        title="We couldn't load the template"
        message={errorMessage(templates.error)}
        onRetry={() => void templates.refetch()}
        retrying={templates.isFetching}
      />
    );
  }
  if (templates.isPending) return <PageLoading label="Loading the template…" />;
  const found = machineTemplateFor(templates.data, id);
  if (!found) {
    // A quality check's or an instruction's id: its own page.
    const other = templates.data.find((template) => template.id === id);
    return other ? <Navigate to={templateHref(other)} replace /> : <TemplateNotFound />;
  }
  // A final inspection's id, from when it and its machine template were one.
  if (found.redirected) return <Navigate to={templateOverviewHref(found.template.id)} replace />;
  const summary = found.template;
  const machineName = holderName(settings.data?.machineModels, summary);
  const general = isGeneral(summary);
  return (
    <>
      <title>{`${machineName} – template · ${APP_NAME}`}</title>
      <MachineHeader
        templateId={id}
        modelCode={summary.modelCode}
        name={summary.name}
        coverImageId={summary.coverImageId}
        tab="overview"
      />
      <TabIntro>
        {general
          ? `${machineName}: assembly instructions and quality checks that are no machine model’s own, each on a tab of its own. Any machine can be given them.`
          : `The machine template of the ${machineName}: its assembly instructions, quality checks and final inspections are kept under it, each on a tab of its own.`}
      </TabIntro>
      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="rounded-lg border border-ink-200 bg-surface">
          <div className="border-b border-ink-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-ink-900">
              {general ? 'General card' : 'Machine template'}
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-x-6 gap-y-5 p-5 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
            <PhotoFrame imageId={summary.coverImageId} noun="cover photo" />
            <dl className="grid content-start gap-y-4 text-sm">
              <Detail label="Template name">{summary.name || 'Untitled template'}</Detail>
              <Detail label="Machine model">{general ? GENERAL_LABEL : machineName}</Detail>
            </dl>
          </div>
        </div>
        <MachineTemplateTiles templateId={id} modelCode={summary.modelCode} />
      </div>
    </>
  );
}
