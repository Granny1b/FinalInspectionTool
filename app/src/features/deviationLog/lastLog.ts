/**
 * Which deviation log (the quality checks', the final inspections' or the spot checks') the
 * Deviations entry of the menu opens: the one this viewer had open last, remembered in this
 * browser. Without storage, or the first time, the quality checks' (the first tab: a machine's
 * quality checks come first).
 */
import { INSPECTION_KINDS, type InspectionKind } from '@modig/shared';

const LOG_KEY = 'deviations.log';

/** The tabs, in the order a machine goes through its checks; then what was found on the fly. */
export const LOG_TABS: readonly { kind: InspectionKind; label: string }[] = [
  { kind: 'quality', label: 'Quality check' },
  { kind: 'final', label: 'Final inspection' },
  { kind: 'spot', label: 'Spot checks' },
];

export function loadLastLog(): InspectionKind {
  try {
    const stored = localStorage.getItem(LOG_KEY);
    return INSPECTION_KINDS.find((kind) => kind === stored) ?? 'quality';
  } catch {
    return 'quality'; // Storage blocked (a private window, cleared site data).
  }
}

export function saveLastLog(kind: InspectionKind): void {
  try {
    localStorage.setItem(LOG_KEY, kind);
  } catch {
    // Storage blocked: the menu opens the first tab.
  }
}
