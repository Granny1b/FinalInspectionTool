import type { TemplateExport, TemplateSummary } from '@modig/shared';
import { CircleCheck, LoaderCircle } from 'lucide-react';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { errorMessage } from '../../lib/api';
import { hasFinalInspection } from './finalInspection';
import { finalInspectionHref, useImportTemplate } from './queries';

type Props = {
  /** A file that passed the checks (transfer.ts), and what it was called. */
  file: TemplateExport;
  fileName: string;
  /** The machine template whose final inspection the file becomes. */
  template: Pick<
    TemplateSummary,
    'id' | 'modelCode' | 'publishedRevision' | 'itemCount' | 'sectionTitles'
  >;
  machineName: string;
  onClose: () => void;
};

const sectionsText = (count: number) => (count === 1 ? '1 section' : `${count} sections`);
const rowsText = (count: number) => (count === 1 ? '1 row' : `${count} rows`);

/**
 * Import JSON on a machine template's Final inspection tab: the file's checklist becomes the
 * draft of this machine's final inspection; the template keeps its name, model and picture. A
 * final inspection that is already there is replaced, which the dialog says before it does it.
 * Opens the checklist in the editor, after saying how many pictures were left out when there were
 * any.
 */
export function ImportFinalInspectionDialog({
  file,
  fileName,
  template,
  machineName,
  onClose,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const importing = useImportTemplate();
  const [imported, setImported] = useState<{ droppedImages: number } | null>(null);
  const close = () => dialogRef.current?.close();
  const { sections, modelCode, modelName } = file.template;
  const rows = sections.reduce((count, section) => count + section.items.length, 0);
  // As the page showed it when the file was chosen: the answer must not change what is asked.
  const [replaces] = useState(() => hasFinalInspection(template));
  const open = finalInspectionHref(template.id);

  function submit() {
    importing.mutate(
      { kind: 'final', templateId: template.id, ...(replaces && { replace: true }), file },
      {
        onSuccess: ({ droppedImages }) => {
          if (droppedImages === 0) void navigate(open);
          else setImported({ droppedImages });
        },
      },
    );
  }

  if (imported) {
    const pictures =
      imported.droppedImages === 1 ? 'One picture' : `${imported.droppedImages} pictures`;
    return (
      <Dialog
        dialogRef={dialogRef}
        title="Final inspection imported"
        description={
          <p className="flex items-start gap-2">
            <CircleCheck size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-ok-fg" />
            <span>
              {`It is a draft. ${pictures} from the file ${
                imported.droppedImages === 1 ? 'was' : 'were'
              } left out: ${
                imported.droppedImages === 1 ? 'it is' : 'they are'
              } not stored in this installation. Add them again in the editor if you need them.`}
            </span>
          </p>
        }
        onClose={onClose}
      >
        <div className="mt-6 flex justify-end">
          <Button autoFocus onClick={() => void navigate(open)}>
            Open final inspection
          </Button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog
      dialogRef={dialogRef}
      title={replaces ? 'Replace the final inspection?' : 'Import final inspection'}
      description={
        <>
          <p>
            From “{fileName}”: {sectionsText(sections.length)}, {rowsText(rows)}
            {modelCode !== template.modelCode && `, written for ${modelName || modelCode}`}. It
            becomes the draft of {machineName}’s final inspection; pictures come along only if they
            are stored in this installation.
          </p>
          {replaces && (
            <p className="mt-2 font-medium text-ink-800">
              {machineName} already has a final inspection (
              {sectionsText(template.sectionTitles?.length ?? 0)}, {rowsText(template.itemCount)} in
              its draft). The file’s checklist replaces that draft
              {template.publishedRevision !== null &&
                `; revision ${template.publishedRevision} stays in use until the new draft is published`}
              .
            </p>
          )}
          {replaces && (
            <p className="mt-2">
              Its rows count as new checkpoints in Insights, unless the file was exported from this
              final inspection.
            </p>
          )}
        </>
      }
      onClose={onClose}
      busy={importing.isPending}
    >
      {importing.isError && (
        <p role="alert" className="mt-4 text-sm font-medium text-nok-fg">
          {errorMessage(importing.error)}
        </p>
      )}
      <div className="mt-6 flex justify-end gap-2">
        {/* First, so showModal() focuses the safe choice. */}
        <Button variant="secondary" onClick={close} disabled={importing.isPending}>
          Cancel
        </Button>
        <Button
          variant={replaces ? 'danger' : 'primary'}
          onClick={submit}
          disabled={importing.isPending}
        >
          {importing.isPending && (
            <LoaderCircle size={16} aria-hidden="true" className="animate-spin" />
          )}
          {importing.isPending
            ? 'Importing…'
            : replaces
              ? 'Replace checklist'
              : 'Import final inspection'}
        </Button>
      </div>
    </Dialog>
  );
}
