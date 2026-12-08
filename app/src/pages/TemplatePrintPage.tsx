import { hasRole, type Template } from '@modig/shared';
import { FileClock } from 'lucide-react';
import { useMemo } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { EmptyState } from '../components/EmptyState';
import { parseAppendix } from '../features/print/links';
import { templatePrint } from '../features/print/model';
import { qualityInstructionsPrint } from '../features/print/quality/instructions';
import { PrintLoadError, PrintLoading, PrintMessage } from '../features/print/PrintStates';
import { PrintView } from '../features/print/PrintView';
import { usePrintImages } from '../features/print/usePrintImages';
import { underItsTemplate } from '../features/templates/finalInspection';
import {
  parseRevision,
  qualityCheckHref,
  templateHref,
  useTemplateDetail,
  useTemplateRevision,
  useTemplates,
} from '../features/templates/queries';
import { TemplateNotFound } from '../features/templates/TemplateNotFound';
import { isMissing } from '../lib/api';
import { useCurrentUser } from '../lib/useMe';
import { personName, usePeopleDirectory } from '../lib/usePeople';
import { modelName, useSettings } from '../lib/useSettings';

type Back = { to: string; label: string };

/**
 * /templates/:id/print[?revision=n][&appendix=1] — a final inspection's checklist as it prints
 * for a new inspection, blank, with an empty front page; for a quality check, its instructions (a manual
 * for the operator, pictures included). Contributors and admins see the draft (marked as such), inspectors the
 * latest published revision; `?revision=n` shows that revision to both. `appendix=1` adds a
 * checklist's reference images.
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
          hint="There is nothing to print until an admin publishes a revision of this checklist."
        />
      </PrintMessage>
    );
  }
  if (!revision.data) return <PrintLoading />;
  return (
    <TemplatePrint
      // A final inspection prints under its machine template's name and picture as they are now.
      template={summary.kind === 'final' ? underItsTemplate(revision.data, summary) : revision.data}
      draft={false}
      back={{ to: templateHref(summary), label: 'Back to the final inspection' }}
    />
  );
}

function RevisionPrint({ id, param }: { id: string; param: string }) {
  const number = parseRevision(param);
  const revision = useTemplateRevision(id, number);
  if (number === null || isMissing(revision.error)) return <NotFound what="revision" />;
  if (revision.isError) return <PrintLoadError query={revision} />;
  if (!revision.data) return <PrintLoading />;
  return (
    <TemplatePrint
      template={revision.data}
      draft={false}
      revision={number}
      back={{ to: `/templates/${id}/revisions/${number}`, label: `Back to revision ${number}` }}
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

/** A final inspection's checklist, or a quality check's instructions. */
function TemplatePrint(props: PrintProps) {
  return props.template.kind === 'quality' ? (
    <QualityTemplatePrint {...props} />
  ) : (
    <FinalTemplatePrint {...props} />
  );
}

/**
 * A quality check's instructions: every row with how, references, time, more information and
 * pictures, nothing to fill in. Its way back is to the quality check's own pages, under its
 * machine.
 */
function QualityTemplatePrint({ template, draft, revision }: PrintProps) {
  const settings = useSettings();
  const people = usePeopleDirectory();
  const directory = people.data;
  const model = useMemo(
    () =>
      settings.data
        ? qualityInstructionsPrint(template, {
            draft,
            companyName: settings.data.companyName,
            modelLabel: modelName(settings.data.machineModels, template.modelCode),
            personName: (email) => personName(directory, email),
          })
        : null,
    [template, draft, settings.data, directory],
  );
  const images = usePrintImages(model, settings.data?.logoImageId, { appendix: false });
  if (settings.isError) return <PrintLoadError query={settings} />;
  if (!model || images.loading) return <PrintLoading />;

  const page = template.parentId
    ? qualityCheckHref(template.parentId, template.id)
    : `/templates/${template.id}`;
  const back: Back =
    revision === undefined
      ? { to: page, label: draft ? 'Back to the editor' : 'Back to the quality check' }
      : { to: `${page}/revisions/${revision}`, label: `Back to revision ${revision}` };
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
