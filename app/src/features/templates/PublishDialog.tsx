import type { PublishIssue } from '@modig/shared';
import clsx from 'clsx';
import { CircleAlert, CornerDownRight, LoaderCircle, Send, Upload } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { Field, INPUT } from '../../components/Field';
import { focusIssue, templateIssueField } from './publishIssues';
import { TEMPLATE_NAME_ID } from './TemplateSettingsCard';
import { errorMessage, isConflict } from '../../lib/api';
import { publishIssuesOf } from './queries';

/** How saving pending edits went; `message` says why it failed, when known. */
export type FlushResult =
  { status: 'saved' } | { status: 'conflict' } | { status: 'failed'; message: string | null };

type Props = {
  /**
   * `publish` (admins) makes the revision. `request` (contributors) asks an admin to: the same
   * checks and the same note, which the admin gets as a suggestion.
   */
  mode?: 'publish' | 'request';
  /** The number this publish creates. */
  revision: number;
  /** The note to start from: the one a contributor suggested with their request. */
  initialNote?: string;
  /** Problems found in the draft when the dialog opened: they are listed instead of the form. */
  issues: PublishIssue[];
  /** The name (a quality check's front page name) is blank: its problem jumps to `nameFieldId`. */
  nameBlank: boolean;
  nameFieldId?: string;
  /** Under the title: what publishing this revision means. */
  description?: string;
  /** Saves pending edits first, so what gets published is what the user sees. */
  flush: () => Promise<FlushResult>;
  /** Publishes the saved draft (or asks for it); rejects with the API's error. */
  publish: (changeNote: string) => Promise<void>;
  /** The server found problems: highlight them in the checklist too. */
  onIssues: () => void;
  /** Someone else changed the draft; the editor shows the conflict. */
  onConflict: () => void;
  onClose: () => void;
};

/**
 * "Publish revision N" with an optional change note (brief §5.2), or for a contributor "Request
 * publish". If the draft isn't complete it lists the problems instead, each a link to the row or
 * section to fix.
 */
export function PublishDialog({
  mode = 'publish',
  revision,
  initialNote = '',
  issues,
  nameBlank,
  nameFieldId = TEMPLATE_NAME_ID,
  description = 'A published revision can’t be changed: later edits go into the next one.',
  flush,
  publish,
  onIssues,
  onConflict,
  onClose,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [serverIssues, setServerIssues] = useState<PublishIssue[] | null>(null);
  const [step, setStep] = useState<'idle' | 'saving' | 'publishing'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState(initialNote);
  const request = mode === 'request';
  const close = () => dialogRef.current?.close();
  const busy = step !== 'idle';

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setStep('saving');
    const flushed = await flush();
    if (flushed.status !== 'saved') {
      setStep('idle');
      if (flushed.status === 'conflict') return conflict();
      // The save's own reason: a refused save (e.g. the model is taken) won't go through on retry.
      setError(
        `Your latest changes couldn’t be saved, so nothing was ${request ? 'sent' : 'published'}. ${
          flushed.message ?? 'Check your connection and try again.'
        }`,
      );
      return;
    }
    setStep('publishing');
    try {
      await publish(note);
      close();
    } catch (failure) {
      setStep('idle');
      if (isConflict(failure)) return conflict();
      const found = publishIssuesOf(failure);
      if (found) {
        setServerIssues(found);
        onIssues();
      } else {
        setError(errorMessage(failure));
      }
    }
  }

  function conflict() {
    onConflict();
    close();
  }

  const problems = serverIssues ?? issues;
  if (problems.length > 0) {
    return (
      <Dialog
        dialogRef={dialogRef}
        title={`Fix ${problems.length === 1 ? 'one problem' : `${problems.length} problems`} before ${request ? 'asking to publish' : 'publishing'}`}
        description="A published revision can’t be changed, so the checklist has to be complete first. They are marked in red in the checklist."
        onClose={onClose}
      >
        <ul className="mt-4 max-h-80 space-y-0.5 overflow-y-auto">
          {problems.map((issue, index) => (
            <li key={index}>
              <button
                type="button"
                onClick={() => {
                  // Closing hands focus back to the Publish button; then move it to the problem.
                  close();
                  focusIssue(
                    issue.target,
                    templateIssueField(problems, issue, nameBlank),
                    nameFieldId,
                  );
                }}
                className="group flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left text-sm text-ink-900 transition-colors hover:bg-nok-bg"
              >
                <CircleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-nok-fg" />
                <span className="min-w-0 flex-1">{issue.message}</span>
                <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 text-xs font-medium text-brand-700 group-hover:underline">
                  <CornerDownRight size={13} aria-hidden="true" />
                  Go to it
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-6 flex justify-end">
          <Button variant="secondary" onClick={close}>
            Close
          </Button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog
      dialogRef={dialogRef}
      title={request ? `Request publish of revision ${revision}` : `Publish revision ${revision}`}
      description={
        request
          ? 'An admin reviews the changes and publishes them, or sends them back with a comment. Nothing changes for anyone until then; you can keep editing meanwhile.'
          : description
      }
      onClose={onClose}
      busy={busy}
    >
      <form onSubmit={(event) => void submit(event)} className="mt-5 space-y-5">
        <Field label="Change note (optional)" hint="What changed, for the revision history.">
          {(control) => (
            <textarea
              {...control}
              rows={3}
              maxLength={1000}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className={clsx(INPUT, 'min-h-20 resize-y py-2')}
            />
          )}
        </Field>
        {error && (
          <p role="alert" className="text-sm font-medium text-nok-fg">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? (
              <LoaderCircle size={16} aria-hidden="true" className="animate-spin" />
            ) : request ? (
              <Send size={16} aria-hidden="true" />
            ) : (
              <Upload size={16} aria-hidden="true" />
            )}
            {step === 'saving'
              ? 'Saving changes…'
              : step === 'publishing'
                ? request
                  ? 'Sending…'
                  : 'Publishing…'
                : request
                  ? 'Send for sign-off'
                  : `Publish revision ${revision}`}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
