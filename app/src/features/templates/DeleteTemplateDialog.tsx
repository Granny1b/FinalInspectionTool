import type { TemplateKind } from '@modig/shared';
import { LoaderCircle } from 'lucide-react';
import { useRef } from 'react';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { errorMessage } from '../../lib/api';

type Props = {
  /** The template's name as the editor shows it. */
  name: string;
  kind: TemplateKind;
  /** A machine template's quality checks, which go with it (their titles). */
  qualityChecks: string[];
  /** How many assembly instructions its model has: they are kept, without a template. */
  instructions?: number;
  /** Published revisions that go with it. */
  revisions: number;
  busy: boolean;
  /** The failed delete's reason, if it failed. */
  error: unknown;
  onDelete: () => void;
  onClose: () => void;
};

/** Asks before a template or a document under one is deleted for good; what was made from it is kept. */
export function DeleteTemplateDialog({
  name,
  kind,
  qualityChecks,
  instructions = 0,
  revisions,
  busy,
  error,
  onDelete,
  onClose,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  // Neither a quality check nor an assembly instruction has inspections or checks of its own.
  const quality = kind !== 'final';
  const history =
    revisions === 0
      ? 'Its draft'
      : `Its draft and ${revisions === 1 ? 'its published revision' : `all ${revisions} published revisions`}`;
  // A machine template goes with its final inspection, if it has one.
  const finalHistory =
    revisions === 0
      ? 'The machine template'
      : `The machine template and its final inspection (${revisions === 1 ? 'one published revision' : `${revisions} published revisions`})`;
  const checks = qualityChecks.length;
  return (
    <Dialog
      dialogRef={dialogRef}
      title={`Delete “${name}”?`}
      description={
        quality ? (
          <>{history} will be deleted; this can’t be undone.</>
        ) : (
          <>
            <p>
              {finalHistory} will be deleted; this can’t be undone. Machines and inspections already
              made from it are kept, with their checklists, reports and deviations.
            </p>
            {checks > 0 && (
              <p className="mt-2 font-medium text-ink-800">
                {checks === 1
                  ? `Its quality check “${qualityChecks[0]}” is deleted too.`
                  : `Its ${checks} quality checks are deleted too: ${qualityChecks.map((name) => `“${name}”`).join(', ')}.`}
              </p>
            )}
            {instructions > 0 && (
              <p className="mt-2">
                {instructions === 1
                  ? 'The model’s assembly instruction is kept'
                  : `The model’s ${instructions} assembly instructions are kept`}
                : still read under Assembly, and edited again once the model has a template.
              </p>
            )}
          </>
        )
      }
      onClose={onClose}
      busy={busy}
    >
      {error !== null && (
        <p role="alert" className="mt-4 text-sm font-medium text-nok-fg">
          {errorMessage(error)}
        </p>
      )}
      <div className="mt-6 flex justify-end gap-2">
        {/* First, so showModal() focuses the safe choice. */}
        <Button variant="secondary" onClick={() => dialogRef.current?.close()} disabled={busy}>
          Cancel
        </Button>
        <Button variant="danger" onClick={onDelete} disabled={busy}>
          {busy && <LoaderCircle size={16} aria-hidden="true" className="animate-spin" />}
          {busy
            ? 'Deleting…'
            : kind === 'assembly'
              ? 'Delete instruction'
              : quality
                ? 'Delete quality check'
                : 'Delete template'}
        </Button>
      </div>
    </Dialog>
  );
}
