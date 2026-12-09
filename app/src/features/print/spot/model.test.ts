import type { FollowUp, Inspection } from '@modig/shared';
import { describe, expect, it } from 'vitest';
import { spotCheckPrint } from './model';

const CONTEXT = {
  companyName: 'Modig Machine Tool',
  modelLabel: 'RigiMill MG',
  personName: (email: string) => (email === 'anna@modig.se' ? 'Anna Andersson' : email),
};

/** 16-character ids, as the schemas want them. */
const id = (prefix: string, n: number) => `${prefix}${String(n).padStart(16 - prefix.length, '0')}`;

function spotCheck(patch: Partial<Inspection> = {}): Inspection {
  return {
    id: id('Insp', 7),
    kind: 'spot',
    number: 'SC-2026-0007',
    templateId: 'spotcheck',
    templateRevision: 1,
    templateSnapshot: { name: 'Spot check', sections: [] },
    machineRef: id('Mach', 3),
    front: {
      machineName: 'Magellan#3',
      modelCode: 'RMMG',
      serialNumber: '2027',
      participants: ['Anna Andersson'],
      location: '',
      date: '2026-12-09',
      about: ' Cable routing behind the cabinet ',
    },
    results: {},
    extraDeviations: [
      {
        id: id('Find', 1),
        description: 'Coolant hose chafes against the cable chain',
        comment: 'Where the chain turns.\nThe sleeve is worn through.',
        resp: 'Mechanics',
        severity: 'major',
        category: 'Assembly',
        photos: [{ imageId: id('Phot', 1), annotations: [], renderedImageId: id('Phot', 2) }],
      },
      { id: id('Find', 2), description: 'Screw missing in the lower cover', severity: 'minor' },
    ],
    state: 'finalised',
    finalisedAt: '2026-12-09T10:00:00.000Z',
    finalisedBy: 'anna@modig.se',
    createdAt: '2026-12-09T08:00:00.000Z',
    createdBy: 'anna@modig.se',
    updatedAt: '2026-12-09T10:00:00.000Z',
    updatedBy: 'anna@modig.se',
    ...patch,
  };
}

const closed: FollowUp = {
  status: 'closed',
  action: 'Screw fitted',
  closedOn: '2026-12-10',
  closedBy: 'Lisa Berg',
  updatedAt: '2026-12-10T08:00:00.000Z',
  updatedBy: 'lisa@modig.se',
};

const field = (model: ReturnType<typeof spotCheckPrint>, label: string) =>
  model.header.find((entry) => entry.label === label)?.value;

describe('a spot check’s printout', () => {
  it('is its findings as cards, in its own words, under the machine’s facts', () => {
    const model = spotCheckPrint(spotCheck(), CONTEXT);
    expect(model.mode).toBe('deviations');
    expect(model.front.title).toBe('Spot check');
    expect(model.header.map((entry) => entry.label)).toEqual([
      'Machine ID',
      'Machine model',
      'Serial number',
      'Date',
      'Done by',
      'Findings',
      'What was looked at',
    ]);
    expect(field(model, 'Machine ID')).toBe('Magellan#3');
    expect(field(model, 'Done by')).toBe('Anna Andersson');
    expect(field(model, 'Findings')).toBe('2');
    expect(field(model, 'What was looked at')).toBe('Cable routing behind the cabinet');
    expect(model.words).toEqual({
      deviations: 'Findings',
      empty: 'No findings: nothing was found.',
      closing: 'All findings closed',
    });
    // No checklist: no revision to name, no section a finding belongs to.
    expect(model.revisionLabel).toBe('');
    expect(model.sections).toEqual([]);
    expect(model.subject).toBe('SC-2026-0007 · Spot check · Magellan#3 · RigiMill MG');
    expect(model.fileName).toBe('SC-2026-0007 Magellan#3 RigiMill MG – Spot check');
  });

  it('prints each finding with its title, description and photos, in no section', () => {
    const model = spotCheckPrint(spotCheck(), CONTEXT);
    if (model.deviations.kind !== 'cards') throw new Error('cards expected');
    const [first, second] = model.deviations.cards;
    expect(first).toMatchObject({
      number: 'D-01',
      ref: null,
      place: '',
      text: 'Coolant hose chafes against the cable chain',
      comment: 'Where the chain turns.\nThe sleeve is worn through.',
      severity: 'major',
      resp: 'Mechanics',
      category: 'Assembly',
    });
    expect(first?.photos).toHaveLength(1);
    expect(second).toMatchObject({ number: 'D-02', place: '', photos: [] });
    expect(second?.closed).toBeUndefined();
  });

  it('says what is left once findings are closed, with what was done about them', () => {
    const model = spotCheckPrint(spotCheck(), {
      ...CONTEXT,
      followUps: { [id('Find', 2)]: closed },
    });
    expect(field(model, 'Findings')).toBe('2 · 1 open');
    if (model.deviations.kind !== 'cards') throw new Error('cards expected');
    expect(model.deviations.cards[1]?.closed).toEqual({
      action: 'Screw fitted',
      closedOn: '2026-12-10',
      closedBy: 'Lisa Berg',
    });
  });

  it('says so when nothing was found or looked at in particular, and when it is a draft', () => {
    const { about: _about, ...front } = spotCheck().front;
    const model = spotCheckPrint(
      spotCheck({ front, extraDeviations: [], state: 'in_progress' }),
      CONTEXT,
    );
    expect(model.header.map((entry) => entry.label)).not.toContain('What was looked at');
    expect(field(model, 'Findings')).toBe('0');
    expect(model.deviations).toEqual({ kind: 'cards', cards: [] });
    expect(model.fileName).toBe('SC-2026-0007 Magellan#3 RigiMill MG – Draft spot check');
  });
});
