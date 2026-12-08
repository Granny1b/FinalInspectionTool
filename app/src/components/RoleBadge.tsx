import { highestRole, ROLE_NAMES, type Role } from '@modig/shared';
import clsx from 'clsx';

const TONES: Record<Role, string> = {
  admin: 'bg-brand-50 text-brand-700 ring-brand-200',
  contributor: 'bg-ok-bg text-ok-fg ring-ok-border',
  inspector: 'bg-ink-100 text-ink-600 ring-ink-200',
};

/** Shows the user's most powerful app role. */
export function RoleBadge({ roles }: { roles: readonly string[] }) {
  const role = highestRole(roles) ?? 'inspector';
  return (
    <span
      className={clsx(
        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset',
        TONES[role],
      )}
    >
      {ROLE_NAMES[role]}
    </span>
  );
}
