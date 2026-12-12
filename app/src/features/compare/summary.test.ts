import type { DiffCounts } from '@modig/shared';
import { describe, expect, it } from 'vitest';
import { summaryParts, unmatchedEntries } from './summary';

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

describe('unmatchedEntries', () => {
  it('marks what the other side has not, one for one', () => {
    expect(unmatchedEntries(['M8x20', 'M10x30'], ['M8x20'])).toEqual([false, true]);
    expect(unmatchedEntries(['M8x20'], ['M8x20', 'M10x30'])).toEqual([false]);
    // Written twice against once: the second is the new one.
    expect(unmatchedEntries(['M8x20', 'M8x20'], ['M8x20'])).toEqual([false, true]);
    expect(unmatchedEntries(['M8x20'], ['M8x20', 'M8x20'])).toEqual([false]);
    // The same entries in another order: nothing to mark on either side.
    expect(unmatchedEntries(['a', 'b'], ['b', 'a'])).toEqual([false, false]);
    expect(unmatchedEntries([], ['a'])).toEqual([]);
  });
});
