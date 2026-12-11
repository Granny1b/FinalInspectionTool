import { finalInspectionTitle } from '@modig/shared';

/**
 * Whether two final inspections would be called the same: "Start-up" and "final inspection –
 * start-up" are.
 */
export function sameFinalInspectionName(a: string, b: string): boolean {
  return finalInspectionTitle(a).toLowerCase() === finalInspectionTitle(b).toLowerCase();
}
