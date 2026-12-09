import type { InspectionDeviation, InspectionFrontInput, MachineCheck } from '@modig/shared';
import { describe, expect, it } from 'vitest';
import { findingsText, removalQuestion, spotChecksOf, spotChecksSummary, withAbout } from './model';

function check(patch: Partial<MachineCheck>): MachineCheck {
  return {
    id: 'S000000000000001',
    kind: 'spot',
    number: 'SC-2026-0001',
    machineName: 'Magellan#3',
    serialNumber: '2027',
    modelCode: 'RMMG',
    date: '2026-12-09',
    state: 'in_progress',
    nokCount: 0,
    okCount: 0,
    filled: 0,
    total: 0,
    templateId: 'spotcheck',
    templateRevision: 1,
    templateName: 'Spot check',
    machineRef: 'M000000000000001',
    updatedAt: '2026-12-09T08:00:00.000Z',
    latestRevision: null,
    changes: null,
    deviations: { open: 0, closed: 0 },
    ...patch,
  };
}

function deviation(patch: Partial<InspectionDeviation>): InspectionDeviation {
  return {
    key: 'X000000000000001',
    number: 'D-01',
    ref: '',
    sectionTitle: '',
    text: '',
    comment: '',
    resp: '',
    severity: 'minor',
    category: '',
    photos: [],
    ...patch,
  } as InspectionDeviation;
}

describe('a spot check’s findings in words', () => {
  it('counts them', () => {
    expect(findingsText(0)).toBe('No findings');
    expect(findingsText(1)).toBe('1 finding');
    expect(findingsText(3)).toBe('3 findings');
  });

  it('asks before removing one with anything on it, naming it and its photos', () => {
    expect(removalQuestion(deviation({}))).toBeNull();
    expect(removalQuestion(deviation({ text: '  ', comment: ' ' }))).toBeNull();
    expect(removalQuestion(deviation({ text: ' Hose chafes ' }))).toBe(
      '“Hose chafes” is removed from the spot check.',
    );
    const photo = { imageId: 'I000000000000001', annotations: [] };
    expect(removalQuestion(deviation({ comment: 'Behind the cabinet', photos: [photo] }))).toBe(
      '“Behind the cabinet” is removed from the spot check, with its photo.',
    );
    expect(removalQuestion(deviation({ photos: [photo, photo] }))).toBe(
      'It is removed from the spot check, with its 2 photos.',
    );
    expect(removalQuestion(deviation({ resp: 'Mechanics' }))).toBe(
      'It is removed from the spot check.',
    );
  });
});

describe('what was looked at', () => {
  const front: InspectionFrontInput = {
    machineName: 'Magellan#3',
    serialNumber: '2027',
    participants: ['Anna Andersson'],
    location: '',
    date: '2026-12-09',
  };

  it('is kept as typed, and is no text at all when nothing is typed', () => {
    expect(withAbout(front, 'Cable routing ')).toEqual({ ...front, about: 'Cable routing ' });
    const cleared = withAbout({ ...front, about: 'Cable routing' }, '');
    expect(cleared).toEqual(front);
    expect('about' in cleared).toBe(false);
  });
});

describe('a machine’s spot checks', () => {
  const checks = [
    check({ id: 'Q000000000000001', kind: 'quality', deviations: { open: 4, closed: 0 } }),
    check({ id: 'S000000000000002', deviations: { open: 2, closed: 1 } }),
    check({ id: 'S000000000000001', state: 'finalised' }),
  ];

  it('are those among its checks, in the order given', () => {
    expect(spotChecksOf(checks).map((entry) => entry.id)).toEqual([
      'S000000000000002',
      'S000000000000001',
    ]);
  });

  it('are summed up beside the heading: how many, and what is still open', () => {
    expect(spotChecksSummary([])).toBe('');
    expect(spotChecksSummary(spotChecksOf(checks))).toBe('2 · 2 open deviations');
    expect(spotChecksSummary([check({ deviations: { open: 1, closed: 0 } })])).toBe(
      '1 · 1 open deviation',
    );
    expect(spotChecksSummary([check({}), check({}), check({})])).toBe('3');
  });
});
