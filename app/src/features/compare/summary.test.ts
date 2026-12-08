import type { DiffCounts } from '@modig/shared';
import { describe, expect, it } from 'vitest';
import { summaryParts } from './summary';

const NONE: DiffCounts = {
  changed: 0,
  added: 0,
  removed: 0,
  moved: 0,
  sectionsAdded: 0,
  sectionsRemoved: 0,
  sectionsRenamed: 0,
};

describe('summaryParts', () => {
  it('says nothing where nothing changed', () => {
    expect(summaryParts(NONE, 'final')).toEqual([]);
  });

  it('counts rows and sections, one or many', () => {
    expect(
      summaryParts(
        { ...NONE, changed: 1, added: 2, removed: 1, moved: 3, sectionsRenamed: 1 },
        'quality',
      ),
    ).toEqual([
      '1 row changed',
      '2 rows added',
      '1 row removed',
      '3 rows moved',
      '1 section renamed',
    ]);
  });

  it('calls an assembly instruction’s rows steps and its sections tasks', () => {
    expect(
      summaryParts({ ...NONE, changed: 2, sectionsAdded: 1, sectionsRemoved: 2 }, 'assembly'),
    ).toEqual(['2 steps changed', '1 task added', '2 tasks removed']);
  });
});
