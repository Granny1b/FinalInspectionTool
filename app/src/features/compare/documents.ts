/** The documents that can be compared, grouped by machine model for the Compare page's picker. */
import { finalInspectionTitle, type MachineModel, type TemplateSummary } from '@modig/shared';
import { hasFinalInspection } from '../templates/finalInspection';
import {
  assemblyEditHref,
  assemblyHref,
  finalInspectionHref,
  qualityCheckHref,
} from '../templates/queries';

export type CompareDocument = { id: string; label: string };
export type CompareGroup = { modelCode: string; label: string; documents: CompareDocument[] };

const byName = new Intl.Collator('sv', { sensitivity: 'base', numeric: true });

/** A document's name as it is shown: a final inspection is called after its machine template. */
export function documentTitle(summary: Pick<TemplateSummary, 'kind' | 'name'>): string {
  if (summary.kind === 'final') return finalInspectionTitle(summary.name);
  return (
    summary.name ||
    (summary.kind === 'quality' ? 'Untitled quality check' : 'Untitled assembly instruction')
  );
}

/** "Final inspection", "Quality check", "Assembly instruction". */
export const KIND_LABELS: Record<TemplateSummary['kind'], string> = {
  final: 'Final inspection',
  quality: 'Quality check',
  assembly: 'Assembly instruction',
};

/**
 * Every document there is to compare, a group to a machine model: its final inspection (once it
 * has one), then its quality checks, then its assembly instructions.
 */
export function compareGroups(
  templates: readonly TemplateSummary[],
  models: readonly MachineModel[] | undefined,
): CompareGroup[] {
  const groups = new Map<string, CompareDocument[]>();
  const add = (modelCode: string, document: CompareDocument) =>
    groups.set(modelCode, [...(groups.get(modelCode) ?? []), document]);
  const order = { final: 0, quality: 1, assembly: 2 };
  const sorted = [...templates].sort(
    (a, b) =>
      order[a.kind] - order[b.kind] ||
      (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER) ||
      byName.compare(a.name, b.name),
  );
  for (const summary of sorted) {
    // A machine template without a checklist has no document of its own.
    if (summary.kind === 'final' && !hasFinalInspection(summary)) continue;
    add(summary.modelCode, { id: summary.id, label: documentTitle(summary) });
  }
  const name = (code: string) => models?.find((model) => model.code === code)?.name ?? code;
  return [...groups]
    .map(([modelCode, documents]) => ({ modelCode, label: name(modelCode), documents }))
    .sort((a, b) => byName.compare(a.label, b.label));
}

/** Where a document's draft is edited. */
export function editorHref(
  templates: readonly TemplateSummary[],
  summary: Pick<TemplateSummary, 'id' | 'kind' | 'parentId' | 'modelCode'>,
): string {
  if (summary.kind === 'assembly') {
    return assemblyEditHref(templates, summary) ?? assemblyHref(summary.id);
  }
  return summary.kind === 'quality' && summary.parentId
    ? qualityCheckHref(summary.parentId, summary.id)
    : finalInspectionHref(summary.id);
}
