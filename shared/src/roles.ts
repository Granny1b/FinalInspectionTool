/**
 * App roles, lowest first: each one may do everything the ones before it may.
 *
 * - `inspector` builds and checks machines: fills in inspections, signs steps, flags what is wrong.
 * - `contributor` also writes the documents (assembly instructions, quality checks, final
 *   inspections) as drafts, and asks for them to be published; sees the flags and fixes them.
 * - `admin` also publishes, deletes, and decides who has which role.
 *
 * A person's role is on the people list; a Static Web Apps role invitation of the same name is
 * honoured for someone not on it.
 */
export const ROLES = ['inspector', 'contributor', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}

/** Keep only the roles this app knows about (drops SWA's built-in `anonymous` / `authenticated`). */
export function appRoles(roles: readonly string[]): Role[] {
  return ROLES.filter((role) => roles.includes(role));
}

/** True if the user may act as `role`: they hold it, or one above it. */
export function hasRole(roles: readonly string[], role: Role): boolean {
  const needed = ROLES.indexOf(role);
  return roles.some((held) => isRole(held) && ROLES.indexOf(held) >= needed);
}

/** The most a user may do: their highest app role, or null without one. */
export function highestRole(roles: readonly string[]): Role | null {
  return appRoles(roles).at(-1) ?? null;
}

/** How a role is shown to people. */
export const ROLE_NAMES: Record<Role, string> = {
  inspector: 'Inspector',
  contributor: 'Contributor',
  admin: 'Admin',
};
