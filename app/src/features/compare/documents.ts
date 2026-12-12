/**
 * The documents that can be compared, grouped by machine model (or general card) for the Compare
 * page's picker.
 */
import {
  finalInspectionTitle,
  GENERAL_LABEL,
  type MachineModel,
  type TemplateSummary,
} from '@modig/shared';
import { assemblyEditHref, assemblyHref, templateHref } from '../templates/queries';

export type CompareDocument = { id: string; label: string };
/** `key` is the model's code, or "general:{card id}" for a general card's documents. */
export type CompareGroup = { key: string; label: string; documents: CompareDocument[] };

const byName = new Intl.Collator('sv', { sensitivity: 'base', numeric: true });

/** Not a model code (those are letters and digits). */
const GENERAL_PREFIX = 'general:';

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
 * has no checklist and is never published. A general card's documents are a group of their own,
 * after the models'.
 */
export function compareGroups(
  templates: readonly TemplateSummary[],
  models: readonly MachineModel[] | undefined,
): CompareGroup[] {
  const groups = new Map<string, CompareDocument[]>();
  const add = (key: string, document: CompareDocument) =>
    groups.set(key, [...(groups.get(key) ?? []), document]);
  const order = { machine: 0, final: 0, quality: 1, assembly: 2 };
  const sorted = [...templates].sort(
    (a, b) =>
      order[a.kind] - order[b.kind] ||
      (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER) ||
      byName.compare(a.name, b.name),
  );
  for (const summary of sorted) {
    if (summary.kind === 'machine') continue;
    const key = summary.modelCode ?? (summary.parentId && `${GENERAL_PREFIX}${summary.parentId}`);
    if (key) add(key, { id: summary.id, label: documentTitle(summary) });
  }
  const label = (key: string) => {
    if (!key.startsWith(GENERAL_PREFIX)) {
      return models?.find((model) => model.code === key)?.name ?? key;
    }
    const id = key.slice(GENERAL_PREFIX.length);
    const card = templates.find((template) => template.id === id);
    return `${card?.name.trim() || 'Untitled'} (${GENERAL_LABEL})`;
  };
  return [...groups]
    .map(([key, documents]) => ({ key, label: label(key), documents }))
    .sort(
      (a, b) =>
        Number(a.key.startsWith(GENERAL_PREFIX)) - Number(b.key.startsWith(GENERAL_PREFIX)) ||
        byName.compare(a.label, b.label),
    );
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
