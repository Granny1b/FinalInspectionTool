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
  /** A machine template's final inspections, which go with it (their titles). */
  finalInspections?: string[];
  /** A machine template's quality checks, which go with it (their titles). */
  qualityChecks: string[];
  /** How many assembly instructions its model has: they are kept, without a template. */
  instructions?: number;
  /** A general card's assembly instructions, which go with it (their titles). */
  cardInstructions?: string[];
  /** A document's published revisions, which go with it. */
  revisions: number;
  busy: boolean;
  /** The failed delete's reason, if it failed. */
  error: unknown;
  onDelete: () => void;
  onClose: () => void;
};

const BUTTONS: Record<TemplateKind, string> = {
  machine: 'Delete template',
  final: 'Delete final inspection',
  quality: 'Delete quality check',
  assembly: 'Delete instruction',
};

/** "Its quality check “Frame” is deleted too." / "Its 2 quality checks are deleted too: “A”, “B”." */
function goesToo(titles: readonly string[], one: string, many: string): string {
  return titles.length === 1
    ? `Its ${one} “${titles[0]}” is deleted too.`
    : `Its ${titles.length} ${many} are deleted too: ${titles.map((title) => `“${title}”`).join(', ')}.`;
}

/**
 * Asks before a machine template, or a document under one, is deleted for good. A document (a
 * final inspection, a quality check, an assembly instruction) goes with its draft and its
 * revisions; a machine template with the final inspections and quality checks it holds. What was
 * made from any of them is kept.
 */
export function DeleteTemplateDialog({
  name,
  kind,
  finalInspections = [],
  qualityChecks,
  instructions = 0,
  cardInstructions = [],
  revisions,
  busy,
  error,
  onDelete,
  onClose,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const history =
    revisions === 0
      ? 'Its draft'
      : `Its draft and ${revisions === 1 ? 'its published revision' : `all ${revisions} published revisions`}`;
  return (
    <Dialog
      dialogRef={dialogRef}
      title={`Delete “${name}”?`}
      description={
        kind === 'machine' ? (
          <>
            <p>
              The machine template will be deleted; this can’t be undone. Machines and inspections
              already made from what it holds are kept, with their checklists, reports and
              deviations.
            </p>
            {finalInspections.length > 0 && (
              <p className="mt-2 font-medium text-ink-800">
                {goesToo(finalInspections, 'final inspection', 'final inspections')}
              </p>
            )}
            {qualityChecks.length > 0 && (
              <p className="mt-2 font-medium text-ink-800">
                {goesToo(qualityChecks, 'quality check', 'quality checks')}
              </p>
            )}
            {cardInstructions.length > 0 && (
              <p className="mt-2 font-medium text-ink-800">
                {goesToo(cardInstructions, 'assembly instruction', 'assembly instructions')}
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
        ) : kind === 'final' ? (
          <>
            {history} will be deleted; this can’t be undone. Its machine template and the other
            documents under it stay. Machines and inspections already made from it are kept, with
            their checklists, reports and deviations.
          </>
        ) : (
          <>{history} will be deleted; this can’t be undone.</>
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
          {busy ? 'Deleting…' : BUTTONS[kind]}
        </Button>
      </div>
    </Dialog>
  );
}
