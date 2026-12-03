import type { ReactNode } from 'react';

/**
 * The line under a machine template's tabs, the same on every tab: what the tab holds on the
 * left, what can be done with it on the right (for admins: import, new, save status).
 */
export function TabIntro({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mt-6 flex min-h-9 flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <p className="max-w-prose text-sm text-ink-600">{children}</p>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
