import { describe, expect, it } from 'vitest';
import { comparedVersions } from './versions';

const versions = (query: string, revisions: number[], unpublished: boolean) =>
  comparedVersions(new URLSearchParams(query), revisions, unpublished);

describe('comparedVersions', () => {
  it('shows what would be published: the draft beside the latest revision', () => {
    expect(versions('', [3, 2, 1], true)).toEqual({ from: 3, to: 'draft' });
  });

  it('shows the two latest revisions when the draft has nothing new', () => {
    expect(versions('', [3, 2, 1], false)).toEqual({ from: 2, to: 3 });
  });

  it('shows the draft beside nothing while nothing is published', () => {
    expect(versions('', [], true)).toEqual({ from: null, to: 'draft' });
    expect(versions('', [], false)).toEqual({ from: null, to: 'draft' });
  });

  it('shows a first revision beside nothing', () => {
    expect(versions('', [1], false)).toEqual({ from: null, to: 1 });
  });

  it('takes both sides from the address', () => {
    expect(versions('from=1&to=3', [3, 2, 1], true)).toEqual({ from: 1, to: 3 });
    expect(versions('from=2&to=draft', [3, 2, 1], false)).toEqual({ from: 2, to: 'draft' });
    // The same one twice, or the newer on the left, is the reader's to choose.
    expect(versions('from=3&to=2', [3, 2, 1], true)).toEqual({ from: 3, to: 2 });
  });

  it('puts the revision before beside a revision that is asked for alone', () => {
    expect(versions('to=2', [3, 2, 1], true)).toEqual({ from: 1, to: 2 });
    expect(versions('to=1', [3, 2, 1], true)).toEqual({ from: null, to: 1 });
  });

  it('counts a revision that was never published as not asked for', () => {
    expect(versions('to=9', [2, 1], false)).toEqual({ from: 1, to: 2 });
    expect(versions('from=9&to=2', [2, 1], false)).toEqual({ from: null, to: 2 });
    expect(versions('from=x&to=01', [2, 1], true)).toEqual({ from: null, to: 'draft' });
  });
});
