import type { FollowUp, Inspection, Item, Section } from '@modig/shared';
import { describe, expect, it } from 'vitest';
import { formatDateTime } from '../../../lib/format';
import { boardImageIds, boardSheet, NO_RESPONSIBLE } from './model';
import { qrPath } from './qr';

const PRINTED_AT = new Date('2026-12-11T13:32:00.000Z');
const CONTEXT = {
  companyName: 'Modig Machine Tool',
  modelLabel: 'RigiMill MG',
  printedAt: PRINTED_AT,
  origin: 'https://inspect.example',
  cards: false,
};

/** 16-character ids, as the schemas want them: "Item000000000007". */
const id = (prefix: string, n: number) => `${prefix}${String(n).padStart(16 - prefix.length, '0')}`;
const items = (section: number, count: number): Item[] =>
  Array.from({ length: count }, (_, index) => ({
    id: id(`I${section}x`, index),
    text: `Checkpoint ${section}.${index}`,
  }));
const section = (n: number, title: string, rows: number): Section => ({
  id: id('Sect', n),
  title,
  items: items(n, rows),
});

const SECTIONS = [section(1, 'Loading area', 3), section(2, 'Tool arena', 3)];
const [row1a, row1b, row1c] = SECTIONS[0]!.items;
const [row2a, row2b] = SECTIONS[1]!.items;

function inspection(patch: Partial<Inspection> = {}): Inspection {
  return {
    id: 'Insp000000000001',
    kind: 'final',
    number: 'FI-2026-0042',
    templateId: 'Tmpl000000000001',
    templateRevision: 2,
    templateSnapshot: { name: 'Final inspection – RigiMill MG', sections: SECTIONS },
    front: {
      machineName: 'Magellan#7',
      modelCode: 'RMMG',
      serialNumber: 'RM-2026-031',
      participants: ['Erik Lund'],
      location: 'Kalmar, Sweden',
      date: '2026-12-11',
    },
    results: {
      // D-01 … D-05, in checklist order.
      [row1a!.id]: { status: 'NOK', comment: 'Sensor cable not labelled.', resp: 'El' },
      [row1b!.id]: {
        status: 'NOK',
        comment: 'Chain too slack.',
        resp: 'Mekanik',
        severity: 'major',
      },
      [row1c!.id]: { status: 'NOK', comment: 'No labels on X2.', resp: 'El', severity: 'critical' },
      [row2a!.id]: { status: 'NOK', severity: 'major' },
      [row2b!.id]: { status: 'NOK', comment: 'Sealant smeared.', resp: 'Montage' },
    },
    extraDeviations: [],
    state: 'in_progress',
    createdAt: '2026-12-11T08:00:00.000Z',
    createdBy: 'anna@modig.se',
    updatedAt: '2026-12-11T08:00:00.000Z',
    updatedBy: 'anna@modig.se',
    ...patch,
  };
}

const followUp = (status: FollowUp['status']): FollowUp => ({
  status,
  action: status === 'closed' ? 'Cleaned.' : '',
  closedOn: status === 'closed' ? '2026-12-11' : '',
  closedBy: status === 'closed' ? 'anna@modig.se' : '',
  updatedAt: '2026-12-11T09:00:00.000Z',
  updatedBy: 'anna@modig.se',
});

describe('the board sheet', () => {
  const model = boardSheet(inspection(), 'final', CONTEXT);

  it('is headed by the machine, with the check’s facts under it and when it was printed', () => {
    expect(model).toMatchObject({
      document: 'board',
      mode: 'board',
      kind: 'final',
      kicker: 'Action list · Final inspection – RigiMill MG',
      machine: 'Magellan#7',
      facts: 'RigiMill MG · S/N RM-2026-031 · FI-2026-0042 · Rev 2',
      printed: formatDateTime(PRINTED_AT.toISOString()),
      subject: 'FI-2026-0042 · Final inspection – RigiMill MG · Magellan#7',
      fileName: 'FI-2026-0042 Magellan#7 – Board sheet',
    });
    expect(model.footer).toBe(
      'Modig Machine Tool · FI-2026-0042 · Magellan#7 · S/N RM-2026-031 · Rev 2 · Board sheet',
    );
  });

  it('is headed by the check’s number when it has no Machine ID', () => {
    const unnamed = boardSheet(
      inspection({ front: { ...inspection().front, machineName: ' ', serialNumber: '' } }),
      'final',
      CONTEXT,
    );
    expect(unnamed.machine).toBe('FI-2026-0042');
    // The number is the heading, so the facts do not repeat it.
    expect(unnamed.facts).toBe('RigiMill MG · Rev 2');
    expect(unnamed.fileName).toBe('FI-2026-0042 – Board sheet');
    expect(unnamed.footer).toContain('S/N —');
  });

  it('groups the open deviations by responsible, alphabetically, those without one last', () => {
    expect(model.groups.map((group) => [group.resp, group.unassigned])).toEqual([
      ['El', false],
      ['Mekanik', false],
      ['Montage', false],
      [NO_RESPONSIBLE, true],
    ]);
    expect(model.counts).toEqual([
      { label: 'El', value: 2 },
      { label: 'Mekanik', value: 1 },
      { label: 'Montage', value: 1 },
      { label: 'No resp.', value: 1 },
    ]);
    expect(model.open).toBe(5);
    expect(model.total).toBe(5);
  });

  it('lists the most severe first within a responsible, each under its own number', () => {
    expect(model.groups[0]!.rows).toEqual([
      {
        number: 'D-03',
        ref: '1.c',
        severity: 'critical',
        wrong: 'No labels on X2.',
        checkpoint: 'Checkpoint 1.2',
      },
      {
        number: 'D-01',
        ref: '1.a',
        severity: 'minor',
        wrong: 'Sensor cable not labelled.',
        checkpoint: 'Checkpoint 1.0',
      },
    ]);
  });

  it('says the checkpoint when nothing was written about it', () => {
    expect(model.groups[3]!.rows).toEqual([
      { number: 'D-04', ref: '2.a', severity: 'major', wrong: 'Checkpoint 2.0', checkpoint: '' },
    ]);
  });

  it('gives an extra finding by its description, its comment under it, and no row', () => {
    const withExtra = boardSheet(
      inspection({
        results: {},
        extraDeviations: [
          {
            id: 'Extr000000000001',
            description: 'Paint damage on door',
            comment: 'Left side',
            resp: 'Paint shop',
            severity: 'critical',
            category: '',
          },
        ],
      }),
      'final',
      CONTEXT,
    );
    expect(withExtra.groups).toEqual([
      {
        resp: 'Paint shop',
        unassigned: false,
        rows: [
          {
            number: 'D-01',
            ref: null,
            severity: 'critical',
            wrong: 'Paint damage on door',
            checkpoint: 'Left side',
          },
        ],
      },
    ]);
  });

  it('leaves out what the deviation log has closed, and counts it', () => {
    const followed = boardSheet(inspection(), 'final', {
      ...CONTEXT,
      followUps: { [row2b!.id]: followUp('closed'), [row1a!.id]: followUp('open') },
    });
    expect(followed.open).toBe(4);
    expect(followed.total).toBe(5);
    expect(followed.groups.map((group) => group.resp)).toEqual(['El', 'Mekanik', NO_RESPONSIBLE]);
    expect(followed.groups[0]!.rows.map((row) => row.number)).toEqual(['D-03', 'D-01']);
  });

  it('has nothing to list when every deviation is closed, or there are none', () => {
    const none = boardSheet(inspection({ results: {} }), 'final', CONTEXT);
    expect(none).toMatchObject({ open: 0, total: 0, groups: [], counts: [] });
  });

  it('links to the machine’s deviations in the log, or to the check without a machine', () => {
    expect(model.link).toEqual({
      url: 'https://inspect.example/inspections/Insp000000000001',
      label: 'Scan to open this inspection',
    });
    expect(
      boardSheet(inspection({ machineRef: 'Mach000000000001' }), 'final', CONTEXT).link,
    ).toEqual({
      url: 'https://inspect.example/deviations/final?machine=Mach000000000001',
      label: 'Scan to open this machine’s deviations',
    });
    const quality = inspection({ kind: 'quality', number: 'QC-2026-0007' });
    expect(boardSheet(quality, 'quality', CONTEXT).link).toEqual({
      url: 'https://inspect.example/quality-checks/Insp000000000001',
      label: 'Scan to open this check',
    });
    expect(
      boardSheet({ ...quality, machineRef: 'Mach000000000001' }, 'quality', CONTEXT).link?.url,
    ).toBe('https://inspect.example/deviations/quality?machine=Mach000000000001');
    expect(boardSheet(inspection(), 'final', { ...CONTEXT, origin: undefined }).link).toBeNull();
  });

  it('prints the open deviations’ cards after it only when asked, photos and all', () => {
    expect(model.deviations).toEqual({ kind: 'none' });
    expect(boardImageIds(model)).toEqual([]);

    const photo = {
      imageId: 'Phot000000000001',
      renderedImageId: 'Rend000000000001',
      annotations: [],
    };
    const withPhotos = inspection({
      results: {
        [row1a!.id]: { status: 'NOK', comment: 'Open', resp: 'El', photos: [photo] },
        [row1b!.id]: {
          status: 'NOK',
          comment: 'Closed',
          resp: 'El',
          photos: [{ ...photo, renderedImageId: 'Rend000000000002' }],
        },
      },
    });
    const withCards = boardSheet(withPhotos, 'final', {
      ...CONTEXT,
      cards: true,
      followUps: { [row1b!.id]: followUp('closed') },
    });
    expect(withCards.deviations.kind).toBe('cards');
    const cards = withCards.deviations.kind === 'cards' ? withCards.deviations.cards : [];
    // In the check's order, the closed one left out as on the sheet.
    expect(cards.map((card) => card.number)).toEqual(['D-01']);
    // The marked-up copy is what prints.
    expect(boardImageIds(withCards)).toEqual(['Rend000000000001']);
  });
});

describe('the QR code', () => {
  it('is one path of its dark modules, a unit square each, from the finder in the corner', () => {
    const { size, path } = qrPath(
      'https://inspect.example/deviations/final?machine=Mach000000000001',
    );
    // Version 1 is 21 modules wide; an address needs more.
    expect(size).toBeGreaterThan(21);
    expect(path.startsWith('M0 0h1v1h-1z')).toBe(true);
    expect(path).toMatch(/^(M\d+ \d+h1v1h-1z)+$/);
  });

  it('grows with what it has to say', () => {
    expect(qrPath('a'.repeat(200)).size).toBeGreaterThan(qrPath('a').size);
  });
});
