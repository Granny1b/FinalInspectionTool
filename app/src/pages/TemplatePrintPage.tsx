import { hasRole, type Template } from '@modig/shared';
import { FileClock } from 'lucide-react';
import { useMemo } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { EmptyState } from '../components/EmptyState';
import { localDate } from '../features/inspections/dates';
import {
  assemblyPrint,
  assemblyTaskChoices,
  parseTasks,
  selectedTasks,
} from '../features/print/assembly/model';
import { TaskPicker } from '../features/print/assembly/TaskPicker';
import { parseAppendix } from '../features/print/links';
import { templatePrint } from '../features/print/model';
import { qualityInstructionsPrint } from '../features/print/quality/instructions';
import { PrintLoadError, PrintLoading, PrintMessage } from '../features/print/PrintStates';
import { PrintView } from '../features/print/PrintView';
import { usePrintImages } from '../features/print/usePrintImages';
import { underItsTemplate } from '../features/templates/finalInspection';
import {
  assemblyEditHref,
  assemblyHref,
  parseRevision,
  templateHref,
  templateLookupHref,
  useTemplateDetail,
  useTemplateRevision,
  useTemplates,
  documentModelLabel,
} from '../features/templates/queries';
import { TemplateNotFound } from '../features/templates/TemplateNotFound';
import { isMissing } from '../lib/api';
import { useCurrentUser } from '../lib/useMe';
import { personName, usePeopleDirectory } from '../lib/usePeople';
import { modelName, useSettings } from '../lib/useSettings';

type Back = { to: string; label: string };

/**
 * /templates/:id/print[?revision=n][&appendix=1][&tasks=1,3][&cover=0] — a final inspection's
 * checklist as it prints for a new inspection, blank, with an empty front page; for a quality
 * check, its instructions (a manual for the operator, pictures included); for an assembly
 * instruction, the instruction itself, all of it or only the tasks in `tasks`, with or without its
 * cover. Contributors and admins see the draft (marked as such), inspectors the latest published
 * revision; `?revision=n` shows that revision to both. `appendix=1` adds a checklist's reference
 * images.
 */
export function TemplatePrintPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const canWrite = hasRole(useCurrentUser().roles, 'contributor');
  const revisionParam = params.get('revision');

  if (revisionParam !== null) return <RevisionPrint id={id} param={revisionParam} />;
  return canWrite ? <DraftPrint id={id} /> : <LatestPrint id={id} />;
}

function DraftPrint({ id }: { id: string }) {
  const query = useTemplateDetail(id);
  if (isMissing(query.error)) return <NotFound />;
  if (query.isError) return <PrintLoadError query={query} />;
  if (!query.data) return <PrintLoading />;
  return (
    <TemplatePrint
      template={query.data.detail.draft}
      draft
      back={{ to: templateHref(query.data.detail.draft), label: 'Back to the editor' }}
    />
  );
}

/** Inspectors work from published revisions only, as on the template page. */
function LatestPrint({ id }: { id: string }) {
  const templates = useTemplates();
  const summary = templates.data?.find((template) => template.id === id);
  const latest = summary?.publishedRevision ?? null;
  const revision = useTemplateRevision(id, latest);

  const failed = templates.isError ? templates : revision.isError ? revision : null;
  if (failed) return <PrintLoadError query={failed} />;
  if (templates.isPending) return <PrintLoading />;
  if (!summary) return <NotFound />;
  if (latest === null) {
    return (
      <PrintMessage>
        <EmptyState
          icon={FileClock}
          title="Not published yet"
          hint={`There is nothing to print until an admin publishes a revision of this ${
            summary.kind === 'assembly' ? 'assembly instruction' : 'checklist'
          }.`}
        />
      </PrintMessage>
    );
  }
  if (!revision.data) return <PrintLoading />;
  return (
    <TemplatePrint
      // A final inspection prints for its machine template's model and with its picture as they
      // are now (the list has both on it).
      template={summary.kind === 'final' ? underItsTemplate(revision.data, summary) : revision.data}
      draft={false}
      back={{ to: templateHref(summary), label: 'Back to the final inspection' }}
    />
  );
}

function RevisionPrint({ id, param }: { id: string; param: string }) {
  const number = parseRevision(param);
  const revision = useTemplateRevision(id, number);
  // Only for a final inspection's picture as it is now; the page works without it.
  const templates = useTemplates();
  const summary = templates.data?.find((template) => template.id === id);
  if (number === null || isMissing(revision.error)) return <NotFound what="revision" />;
  if (revision.isError) return <PrintLoadError query={revision} />;
  if (!revision.data || templates.isPending) return <PrintLoading />;
  return (
    <TemplatePrint
      template={
        summary?.kind === 'final' ? underItsTemplate(revision.data, summary) : revision.data
      }
      draft={false}
      revision={number}
      back={{
        to: `${templateLookupHref(id)}/revisions/${number}`,
        label: `Back to revision ${number}`,
      }}
    />
  );
}

type PrintProps = {
  template: Template;
  draft: boolean;
  back: Back;
  /** The revision asked for (`?revision=n`), so a quality check's way back leads to it. */
  revision?: number;
};

/** A final inspection's checklist, a quality check's instructions or an assembly instruction. */
function TemplatePrint(props: PrintProps) {
  // A machine template holds documents and has nothing to print itself.
  if (props.template.kind === 'machine') return <NotFound />;
  if (props.template.kind === 'assembly') return <AssemblyTemplatePrint {...props} />;
  return props.template.kind === 'quality' ? (
    <QualityTemplatePrint {...props} />
  ) : (
    <FinalTemplatePrint {...props} />
  );
}

/**
 * An assembly instruction: its tasks and steps with instructions, bolts, parts, documents and
 * pictures, nothing to fill in. All of it, or the tasks ticked in the toolbar (`?tasks=1,3`),
 * with its cover unless that is switched off (`?cover=0`). Every page says which revision it is
 * and that it is uncontrolled when printed. Its way back is to where it came from: the editor for
 * the draft, the instruction for its latest revision, an older revision's own page.
 */
function AssemblyTemplatePrint({ template, draft, revision }: PrintProps) {
  const settings = useSettings();
  const people = usePeopleDirectory();
  const templates = useTemplates();
  const directory = people.data;
  const [params, setParams] = useSearchParams();
  const choices = useMemo(() => assemblyTaskChoices(template.sections), [template.sections]);
  const tasksParam = params.get('tasks');
  const tasks = useMemo(
    () => selectedTasks(parseTasks(tasksParam), choices.length),
    [tasksParam, choices.length],
  );
  const cover = params.get('cover') !== '0';
  // The day the preview was opened: what the pages say they were printed on.
  const printedOn = useMemo(() => localDate(), []);
  const model = useMemo(
    () =>
      settings.data
        ? assemblyPrint(template, {
            draft,
            printedOn,
            tasks,
            cover,
            companyName: settings.data.companyName,
            modelLabel: documentModelLabel(
              templates.data ?? [],
              settings.data.machineModels,
              template,
            ),
            personName: (email) => personName(directory, email),
          })
        : null,
    [template, draft, printedOn, tasks, cover, settings.data, directory, templates.data],
  );
  const images = usePrintImages(model, settings.data?.logoImageId, { appendix: false });
  if (settings.isError) return <PrintLoadError query={settings} />;
  if (!model || images.loading) return <PrintLoading />;

  const summary = templates.data?.find((entry) => entry.id === template.id);
  const read = assemblyHref(template.id);
  const back: Back = draft
    ? {
        to: assemblyEditHref(templates.data ?? [], template) ?? read,
        label: 'Back to the editor',
      }
    : revision === undefined || revision === summary?.publishedRevision
      ? { to: read, label: 'Back to the instruction' }
      : { to: `${read}/revisions/${revision}`, label: `Back to revision ${revision}` };

  /** Changes the address in place, keeping `revision`. */
  const setParam = (name: string, value: string | null) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value === null) next.delete(name);
        else next.set(name, value);
        return next;
      },
      { replace: true },
    );
  return (
    <PrintView
      model={model}
      images={images}
      subject={model.subject}
      revision={model.revisionLabel}
      back={back}
      choices={
        <>
          {choices.length > 0 && (
            <TaskPicker
              tasks={choices}
              value={tasks}
              onChange={(numbers) => setParam('tasks', numbers ? numbers.join(',') : null)}
            />
          )}
          <label className="flex items-center gap-2 text-sm whitespace-nowrap text-ink-800 pointer-coarse:min-h-10">
            <input
              type="checkbox"
              className="size-4 accent-brand-600"
              checked={cover}
              onChange={(event) => setParam('cover', event.target.checked ? null : '0')}
            />
            Cover page
          </label>
        </>
      }
    />
  );
}

/**
 * A quality check's instructions: every row with how, references, time, more information and
 * pictures, nothing to fill in. Its way back is to the quality check's own pages, under its
 * machine.
 */
function QualityTemplatePrint({ template, draft, back: page, revision }: PrintProps) {
  const settings = useSettings();
  const people = usePeopleDirectory();
  // For a general card's quality check: the card's name stands where a model's would.
  const templates = useTemplates();
  const directory = people.data;
  const model = useMemo(
    () =>
      settings.data
        ? qualityInstructionsPrint(template, {
            draft,
            companyName: settings.data.companyName,
            modelLabel: documentModelLabel(
              templates.data ?? [],
              settings.data.machineModels,
              template,
            ),
            personName: (email) => personName(directory, email),
          })
        : null,
    [template, draft, settings.data, directory, templates.data],
  );
  const images = usePrintImages(model, settings.data?.logoImageId, { appendix: false });
  if (settings.isError) return <PrintLoadError query={settings} />;
  if (!model || images.loading) return <PrintLoading />;

  // The page it was opened from, under the machine template it has now (an older revision names
  // the one it had when it was published).
  const back: Back =
    revision === undefined
      ? { to: page.to, label: draft ? 'Back to the editor' : 'Back to the quality check' }
      : page;
  return (
    <PrintView
      model={model}
      images={images}
      subject={model.subject}
      revision={model.revisionLabel}
      back={back}
    />
  );
}

function FinalTemplatePrint({ template, draft, back }: PrintProps) {
  const settings = useSettings();
  const [params, setParams] = useSearchParams();
  const appendix = parseAppendix(params.get('appendix'));
  const model = useMemo(
    () =>
      settings.data
        ? templatePrint(template, {
            draft,
            companyName: settings.data.companyName,
            modelLabel: modelName(settings.data.machineModels, template.modelCode),
          })
        : null,
    [template, draft, settings.data],
  );
  const images = usePrintImages(model, settings.data?.logoImageId, { appendix });
  if (settings.isError) return <PrintLoadError query={settings} />;
  if (!model || images.loading) return <PrintLoading />;

  /** Changes the address in place, keeping `revision`. */
  const setAppendix = (value: boolean) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set('appendix', '1');
        else next.delete('appendix');
        return next;
      },
      { replace: true },
    );
  return (
    <PrintView
      model={model}
      images={images}
      subject={model.checklistName}
      revision={model.revisionLabel}
      back={back}
      appendix={{ value: appendix, onChange: setAppendix }}
    />
  );
}

function NotFound({ what }: { what?: 'revision' }) {
  return (
    <PrintMessage>
      <TemplateNotFound what={what} />
    </PrintMessage>
  );
}
