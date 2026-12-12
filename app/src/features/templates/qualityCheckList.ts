import {
  compareQualityChecks,
  isInstructionOf,
  machineTemplateName,
  type TemplateSummary,
} from '@modig/shared';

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

/** The final inspections of every machine template, by its id, by name. */
export function finalInspectionsByMachine(
  list: readonly TemplateSummary[],
): Map<string, TemplateSummary[]> {
  const byMachine = new Map<string, TemplateSummary[]>();
  for (const inspection of list) {
    if (inspection.kind !== 'final' || !inspection.parentId) continue;
    byMachine.set(inspection.parentId, [...(byMachine.get(inspection.parentId) ?? []), inspection]);
  }
  return byMachine;
}

/**
 * A machine template's final inspections by name, for its card and list row: "RigiMill MG,
 * Start-up (draft)", without the words every one's title starts with and with "(draft)" for one
 * never published. '' without any.
 */
export function finalInspectionNames(inspections: readonly TemplateSummary[]): string {
  return inspections
    .map((inspection) => {
      const name = machineTemplateName(inspection.name) || inspection.name.trim() || 'Untitled';
      return inspection.publishedRevision === null ? `${name} (draft)` : name;
    })
    .join(', ');
}

/**
 * When a machine template or anything of these kept under it was last edited, and by whom: what
 * its row says, so an edit to its final inspection shows as it did when the two were one.
 */
export function lastEdited(
  template: TemplateSummary,
  documents: readonly TemplateSummary[],
): Pick<TemplateSummary, 'updatedAt' | 'updatedBy'> {
  return [template, ...documents].reduce((latest, entry) =>
    entry.updatedAt > latest.updatedAt ? entry : latest,
  );
}

/**
 * The assembly instructions of every machine template, by its id (they are kept under the
 * template of their model; a general card's under the card), by name.
 */
export function instructionsByMachine(
  list: readonly TemplateSummary[],
): Map<string, TemplateSummary[]> {
  const byMachine = new Map<string, TemplateSummary[]>();
  for (const template of list) {
    if (template.kind !== 'machine') continue;
    byMachine.set(
      template.id,
      list.filter((entry) => isInstructionOf(template, entry)),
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
