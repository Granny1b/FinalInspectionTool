import { compareQualityChecks, type TemplateSummary } from '@modig/shared';

/**
 * A machine's quality checks by name, for its card and list row: "Pre start up, Frame (draft)",
 * with "(draft)" for one never published. '' without any.
 */
export function qualityCheckNames(checks: readonly TemplateSummary[]): string {
  return checks
    .map((check) => {
      const name = check.quality?.name.trim() || check.name.trim() || 'Untitled';
      return check.publishedRevision === null ? `${name} (draft)` : name;
    })
    .join(', ');
}

/** The quality checks of every machine template, by its id, in the order they are done. */
export function qualityChecksByMachine(
  list: readonly TemplateSummary[],
): Map<string, TemplateSummary[]> {
  const byMachine = new Map<string, TemplateSummary[]>();
  for (const check of list) {
    if (check.kind !== 'quality' || !check.parentId) continue;
    byMachine.set(check.parentId, [...(byMachine.get(check.parentId) ?? []), check]);
  }
  for (const checks of byMachine.values()) checks.sort(compareQualityChecks);
  return byMachine;
}

/**
 * The assembly instructions of every machine template, by its id (they are kept under the
 * template of their model), by name.
 */
export function instructionsByMachine(
  list: readonly TemplateSummary[],
): Map<string, TemplateSummary[]> {
  const byMachine = new Map<string, TemplateSummary[]>();
  for (const template of list) {
    if (template.kind !== 'final') continue;
    byMachine.set(
      template.id,
      list.filter((entry) => entry.kind === 'assembly' && entry.modelCode === template.modelCode),
    );
  }
  return byMachine;
}

/** A machine's assembly instructions by name: "Base frame, Gantry (draft)". '' without any. */
export function instructionNames(instructions: readonly TemplateSummary[]): string {
  return instructions
    .map((instruction) => {
      const name = instruction.name.trim() || 'Untitled';
      return instruction.publishedRevision === null ? `${name} (draft)` : name;
    })
    .join(', ');
}
