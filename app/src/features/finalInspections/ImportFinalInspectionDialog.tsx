import { machineTemplateName, type TemplateExport } from '@modig/shared';
import { CircleCheck, LoaderCircle } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { errorMessage } from '../../lib/api';
import { finalInspectionHref, useImportTemplate } from '../templates/queries';
import { NameField } from './NameField';
import { sameFinalInspectionName } from './names';

type Props = {
  /** A file that passed the checks (templates/transfer.ts), and what it was called. */
  file: TemplateExport;
  fileName: string;
  /** The machine template it is imported under. */
  parentId: string;
  /** That template's model, to say when the file was made for another. */
  modelCode: string;
  machineName: string;
  /** The machine template's other final inspections. */
  taken: readonly { name: string }[];
  onClose: () => void;
};

const sectionsText = (count: number) => (count === 1 ? '1 section' : `${count} sections`);
const rowsText = (count: number) => (count === 1 ? '1 row' : `${count} rows`);

/**
 * Import JSON on a machine template's Final inspections tab: the file's checklist becomes a new,
 * unpublished final inspection of this machine template, beside the ones it has, under the name
 * chosen here (the file's to start with). The model and the picture stay the machine template's.
 * Opens it in the editor, after saying how many pictures were left out when there were any.
 */
export function ImportFinalInspectionDialog({
  file,
  fileName,
  parentId,
  modelCode,
  machineName,
  taken,
  onClose,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const importing = useImportTemplate();
  const { sections } = file.template;
  // The file's name, or what is left of it when the machine template has one by that name: a
  // second import of a file is told apart by the person, not by a number we make up.
  const [name, setName] = useState(() => {
    const fromFile = file.template.name.trim();
    const short = machineTemplateName(fromFile) || fromFile;
    return taken.some((other) => sameFinalInspectionName(other.name, short)) ? '' : short;
  });
  const [imported, setImported] = useState<{ id: string; droppedImages: number } | null>(null);
  const close = () => dialogRef.current?.close();
  const rows = sections.reduce((count, section) => count + section.items.length, 0);
  const otherModel =
    file.template.modelCode !== modelCode
      ? file.template.modelName || file.template.modelCode
      : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    importing.mutate(
      { kind: 'final', parentId, name, file },
      {
        onSuccess: ({ loaded, droppedImages }) => {
          const id = loaded.detail.draft.id;
          if (droppedImages === 0) void navigate(finalInspectionHref(parentId, id));
          else setImported({ id, droppedImages });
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
              {`It is a new draft. ${pictures} from the file ${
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
          <Button
            autoFocus
            onClick={() => void navigate(finalInspectionHref(parentId, imported.id))}
          >
            Open final inspection
          </Button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog
      dialogRef={dialogRef}
      title="Import final inspection"
      description={
        <>
          From “{fileName}”: {sectionsText(sections.length)}, {rowsText(rows)}. It becomes a new
          draft for {machineName}, beside the final inspections it has; pictures come along only if
          they are stored in this installation.
          {otherModel && ` The file was exported for ${otherModel}.`}
        </>
      }
      onClose={onClose}
      busy={importing.isPending}
    >
      <form onSubmit={submit} className="mt-6 space-y-5">
        <NameField name={name} taken={taken} onChange={setName} />
        {importing.isError && (
          <p role="alert" className="text-sm font-medium text-nok-fg">
            {errorMessage(importing.error)}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={close} disabled={importing.isPending}>
            Cancel
          </Button>
          <Button type="submit" disabled={importing.isPending || !name.trim()}>
            {importing.isPending && (
              <LoaderCircle size={16} aria-hidden="true" className="animate-spin" />
            )}
            {importing.isPending ? 'Importing…' : 'Import final inspection'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
