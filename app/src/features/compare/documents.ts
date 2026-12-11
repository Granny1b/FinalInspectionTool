/** The documents that can be compared, grouped by machine model for the Compare page's picker. */
import { finalInspectionTitle, type MachineModel, type TemplateSummary } from '@modig/shared';
import { assemblyEditHref, assemblyHref, templateHref } from '../templates/queries';

export type CompareDocument = { id: string; label: string };
export type CompareGroup = { modelCode: string; label: string; documents: CompareDocument[] };

const byName = new Intl.Collator('sv', { sensitivity: 'base', numeric: true });

const UNTITLED: Record<TemplateSummary['kind'], string> = {
  machine: 'Untitled template',
  final: 'Untitled final inspection',
  quality: 'Untitled quality check',
  assembly: 'Untitled assembly instruction',
};

/** A document's name as it is shown: a final inspection's is "Final inspection – Start-up". */
export function documentTitle(summary: Pick<TemplateSummary, 'kind' | 'name'>): string {
  if (summary.kind === 'final' && summary.name.trim()) return finalInspectionTitle(summary.name);
  return summary.name || UNTITLED[summary.kind];
}

/** "Final inspection", "Quality check", "Assembly instruction". */
export const KIND_LABELS: Record<TemplateSummary['kind'], string> = {
  machine: 'Machine template',
  final: 'Final inspection',
  quality: 'Quality check',
  assembly: 'Assembly instruction',
};

/**
 * Every document there is to compare, a group to a machine model: its final inspections, then
 * its quality checks, then its assembly instructions. The machine template itself is none: it
 * has no checklist and is never published.
 */
export function compareGroups(
  templates: readonly TemplateSummary[],
  models: readonly MachineModel[] | undefined,
): CompareGroup[] {
  const groups = new Map<string, CompareDocument[]>();
  const add = (modelCode: string, document: CompareDocument) =>
    groups.set(modelCode, [...(groups.get(modelCode) ?? []), document]);
  const order = { machine: 0, final: 0, quality: 1, assembly: 2 };
  const sorted = [...templates].sort(
    (a, b) =>
      order[a.kind] - order[b.kind] ||
      (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER) ||
      byName.compare(a.name, b.name),
  );
  for (const summary of sorted) {
    if (summary.kind === 'machine') continue;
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
  return templateHref(summary);
}
