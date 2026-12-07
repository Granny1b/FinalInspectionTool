import type { TemplateSummary } from '@modig/shared';
import { describe, expect, it } from 'vitest';
import { findInstructions, matchCountText, searchWords } from './instructionSearch';

function instruction(id: string, name: string, tasks: string[]): TemplateSummary {
  return {
    id,
    kind: 'assembly',
    name,
    modelCode: 'HHV3',
    publishedRevision: 1,
    publishedName: name,
    publishedModelCode: 'HHV3',
    draftRevision: 2,
    hasUnpublishedChanges: false,
    itemCount: 10,
    totalMinutes: 90,
    sectionTitles: tasks,
    updatedAt: '2026-11-05T08:00:00.000Z',
    updatedBy: 'anna@modig.se',
  };
}

const BED = instruction('bed', 'Assembly HHV-3', ['OP10 - Assembly Bed', 'Gantry', 'Covers']);
const INSPECTION = instruction('inspection', 'Inspection 1', ['GENERELLT', 'BASE', 'LITEN BÄDD']);
const GANTRY = instruction('gantry', 'Gantry option', ['Rails', 'Motor']);
const ALL = [BED, GANTRY, INSPECTION];

const ids = (found: ReturnType<typeof findInstructions>) =>
  found.map(({ instruction: { id } }) => id);

describe('searchWords', () => {
  it('splits at spaces and folds the case, Swedish letters too', () => {
    expect(searchWords('  Liten  BÄDD ')).toEqual(['liten', 'bädd']);
    expect(searchWords('   ')).toEqual([]);
  });
});

describe('findInstructions', () => {
  it('finds them all, in the order given, without a search', () => {
    expect(findInstructions(ALL, ' ')).toEqual(
      ALL.map((instruction) => ({ instruction, tasks: [] })),
    );
  });

  it('finds an instruction by part of its name, whatever the case', () => {
    expect(ids(findInstructions(ALL, 'inspect'))).toEqual(['inspection']);
    expect(ids(findInstructions(ALL, 'HHV-3'))).toEqual(['bed']);
  });

  it('finds an instruction by one of its tasks, and says which', () => {
    expect(findInstructions(ALL, 'bädd')).toEqual([
      { instruction: INSPECTION, tasks: [{ number: 3, title: 'LITEN BÄDD' }] },
    ]);
  });

  it('wants every word, in the name or in a task', () => {
    // "hhv-3" is in the name, "covers" in a task.
    expect(findInstructions(ALL, 'hhv-3 covers')).toEqual([
      { instruction: BED, tasks: [{ number: 3, title: 'Covers' }] },
    ]);
    expect(findInstructions(ALL, 'hhv-3 motor')).toEqual([]);
  });

  it('puts the ones found by name before the ones found by a task', () => {
    // By name the bed's comes first; only the gantry option is called "gantry".
    expect(ids(findInstructions(ALL, 'gantry'))).toEqual(['gantry', 'bed']);
    expect(findInstructions(ALL, 'gantry')[1]?.tasks).toEqual([{ number: 2, title: 'Gantry' }]);
  });

  it('reads the published name, as the list shows it', () => {
    const renamed = { ...GANTRY, name: 'Portal option (draft)' };
    expect(ids(findInstructions([renamed], 'gantry'))).toEqual(['gantry']);
    expect(findInstructions([renamed], 'portal')).toEqual([]);
  });

  it('finds nothing in an instruction without tasks but its name', () => {
    const bare = { ...GANTRY, sectionTitles: undefined };
    expect(ids(findInstructions([bare], 'gantry'))).toEqual(['gantry']);
    expect(findInstructions([bare], 'rails')).toEqual([]);
  });
});

describe('matchCountText', () => {
  it('says how many of them a search left', () => {
    expect(matchCountText(0, 30)).toBe('No instructions match');
    expect(matchCountText(1, 30)).toBe('1 of 30 instructions matches');
    expect(matchCountText(3, 30)).toBe('3 of 30 instructions match');
    expect(matchCountText(1, 1)).toBe('1 of 1 instruction matches');
  });
});
