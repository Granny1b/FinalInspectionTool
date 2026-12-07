import { CircleCheck, X } from 'lucide-react';

/**
 * "Sent to the admins" after a step or a row was flagged: at the bottom of the window, as the
 * undo of a delete, said where the eyes are. It stays until it is dismissed.
 */
export function FlagSentNotice({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-6 z-30 flex justify-center px-4"
    >
      <div className="pointer-events-auto flex items-center gap-2 rounded-lg border border-ok-border bg-ok-bg py-2 pr-1.5 pl-4 text-sm font-medium text-ok-fg shadow-lg">
        <CircleCheck size={16} aria-hidden="true" />
        Sent to the admins. Thank you.
        <button
          type="button"
          aria-label="Dismiss"
          onClick={onDismiss}
          className="flex size-8 items-center justify-center rounded-md hover:bg-ok-border/40"
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
