/** A comparison in words: how many rows and sections changed, for the line above the columns. */
import type { DiffCounts, TemplateKind } from '@modig/shared';

/** What its rows are called. */
export const NOUNS: Record<
  TemplateKind,
  { row: string; rows: string; section: string; sections: string }
> = {
  machine: { row: 'row', rows: 'rows', section: 'section', sections: 'sections' },
  final: { row: 'row', rows: 'rows', section: 'section', sections: 'sections' },
  quality: { row: 'row', rows: 'rows', section: 'section', sections: 'sections' },
  assembly: { row: 'step', rows: 'steps', section: 'task', sections: 'tasks' },
};

export const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "3 rows changed · 1 added · 2 removed · 1 moved", and the same of sections. */
export function summaryParts(counts: DiffCounts, kind: TemplateKind): string[] {
  const nouns = NOUNS[kind];
  return [
    counts.changed > 0 && `${count(counts.changed, nouns.row, nouns.rows)} changed`,
    counts.added > 0 && `${count(counts.added, nouns.row, nouns.rows)} added`,
    counts.removed > 0 && `${count(counts.removed, nouns.row, nouns.rows)} removed`,
    counts.moved > 0 && `${count(counts.moved, nouns.row, nouns.rows)} moved`,
    counts.sectionsAdded > 0 &&
      `${count(counts.sectionsAdded, nouns.section, nouns.sections)} added`,
    counts.sectionsRemoved > 0 &&
      `${count(counts.sectionsRemoved, nouns.section, nouns.sections)} removed`,
    counts.sectionsRenamed > 0 &&
      `${count(counts.sectionsRenamed, nouns.section, nouns.sections)} renamed`,
  ].filter((part): part is string => Boolean(part));
}
