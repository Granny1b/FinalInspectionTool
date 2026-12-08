import type { PublishRequest } from '@modig/shared';
import { GitCompareArrows, LoaderCircle, Undo2, Upload, X } from 'lucide-react';
import { Button, ButtonLink } from '../../components/Button';
import { Callout } from '../../components/Callout';
import { formatDateTime } from '../../lib/format';
import { useAccess } from '../../lib/useMe';
import { usePersonName } from '../../lib/usePeople';

type Props = {
  request: PublishRequest;
  /** The revision publishing the draft makes. */
  revision: number;
  /** The draft beside the latest revision; left out where that is already on screen. */
  compareHref?: string | undefined;
  /** Admins, for a waiting request: publish the draft, or send the request back. */
  onPublish?: (() => void) | undefined;
  onSendBack?: (() => void) | undefined;
  /** Withdraws a waiting request, or puts away one that was sent back. */
  onWithdraw: () => void;
  /** A withdrawal is on its way. */
  busy?: boolean;
};

/**
 * A document's publish request, across its page. To the one who signs off: who asks, their note,
 * and Publish or Send back. To those who write it: that it waits, or what the admin wants
 * changed.
 */
export function PublishRequestBanner({
  request,
  revision,
  compareHref,
  onPublish,
  onSendBack,
  onWithdraw,
  busy = false,
}: Props) {
  const { isAdmin } = useAccess();
  const personName = usePersonName();
  const compare = compareHref && (
    <ButtonLink variant="secondary" to={compareHref}>
      <GitCompareArrows size={16} aria-hidden="true" />
      See changes
    </ButtonLink>
  );

  if (request.status === 'returned') {
    return (
      <Callout
        tone="error"
        role="status"
        actions={
          <Button variant="secondary" onClick={onWithdraw} disabled={busy}>
            <X size={16} aria-hidden="true" />
            Dismiss
          </Button>
        }
      >
        <strong className="font-semibold">
          Sent back by {request.returnedBy ? personName(request.returnedBy) : 'an admin'}
          {request.returnedAt && ` · ${formatDateTime(request.returnedAt)}`}.
        </strong>{' '}
        Not published. Change the draft, then request publish again.
        {request.comment && (
          <span className="mt-1 block wrap-break-word whitespace-pre-line">
            “{request.comment}”
          </span>
        )}
      </Callout>
    );
  }

  const who = personName(request.requestedBy);
  const note = request.changeNote && (
    <span className="mt-1 block wrap-break-word whitespace-pre-line text-ink-700">
      “{request.changeNote}”
    </span>
  );
  const withdraw = (
    <Button variant="secondary" onClick={onWithdraw} disabled={busy}>
      {busy ? (
        <LoaderCircle size={16} aria-hidden="true" className="animate-spin" />
      ) : (
        <Undo2 size={16} aria-hidden="true" />
      )}
      Withdraw request
    </Button>
  );
  if (isAdmin && onPublish) {
    return (
      <Callout
        tone="info"
        role="status"
        actions={
          <>
            {compare}
            {onSendBack && (
              <Button variant="secondary" onClick={onSendBack} disabled={busy}>
                <Undo2 size={16} aria-hidden="true" />
                Send back
              </Button>
            )}
            <Button onClick={onPublish} disabled={busy}>
              <Upload size={16} aria-hidden="true" />
              Publish
            </Button>
          </>
        }
      >
        <strong className="font-semibold">
          {who} asks to publish this as revision {revision}.
        </strong>{' '}
        <span className="text-ink-600">{formatDateTime(request.requestedAt)}</span>
        {note}
      </Callout>
    );
  }
  return (
    <Callout
      tone="info"
      role="status"
      actions={
        <>
          {compare}
          {withdraw}
        </>
      }
    >
      <strong className="font-semibold">Waiting for sign-off.</strong> Asked by {who} ·{' '}
      {formatDateTime(request.requestedAt)}. An admin publishes it or sends it back; it can be
      edited meanwhile.
      {note}
    </Callout>
  );
}
