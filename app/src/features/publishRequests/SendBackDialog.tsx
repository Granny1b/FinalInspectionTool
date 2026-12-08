import type { PublishRequest } from '@modig/shared';
import clsx from 'clsx';
import { LoaderCircle, Undo2 } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { Field, INPUT } from '../../components/Field';
import { errorMessage } from '../../lib/api';
import { returnPublishRequest } from './queries';

type Props = {
  templateId: string;
  /** Who asked, as shown: "Elin Berg". */
  requester: string;
  /** The request as it is after it was sent back. */
  onSent: (request: PublishRequest) => void;
  onClose: () => void;
};

/** An admin sends a publish request back, saying what needs to change before it is published. */
export function SendBackDialog({ templateId, requester, onSent, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const text = comment.trim();
    setMissing(!text);
    if (!text) return;
    setError(null);
    setBusy(true);
    try {
      onSent(await returnPublishRequest(templateId, text));
      dialogRef.current?.close();
    } catch (failure) {
      setBusy(false);
      setError(errorMessage(failure));
    }
  }

  return (
    <Dialog
      dialogRef={dialogRef}
      title="Send back"
      description={`Nothing is published. ${requester} sees your comment on the document and can ask again once it is changed.`}
      onClose={onClose}
      busy={busy}
    >
      <form onSubmit={(event) => void submit(event)} noValidate className="mt-5 space-y-5">
        <Field
          label="What needs to change"
          error={missing ? 'Say what needs to change.' : undefined}
        >
          {(control) => (
            <textarea
              {...control}
              rows={4}
              maxLength={2000}
              required
              autoFocus
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              className={clsx(INPUT, 'min-h-24 resize-y py-2')}
            />
          )}
        </Field>
        {error && (
          <p role="alert" className="text-sm font-medium text-nok-fg">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => dialogRef.current?.close()} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? (
              <LoaderCircle size={16} aria-hidden="true" className="animate-spin" />
            ) : (
              <Undo2 size={16} aria-hidden="true" />
            )}
            {busy ? 'Sending…' : 'Send back'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
