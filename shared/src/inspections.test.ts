import { describe, expect, it } from 'vitest';
import {
  extraFindingPlace,
  CreateInspectionRequestSchema,
  EXTRA_DEVIATION_REF,
  InspectionDraftInputSchema,
  deriveDeviations,
  compareNumbersDescending,
  formatInspectionNumber,
  hasChecklist,
  inspectionProgress,
  InspectionSummarySchema,
  parseInspectionNumber,
  snapshotTemplate,
  SPOT_CHECK_TEMPLATE,
  spotCheckSnapshot,
  StartQualityCheckRequestSchema,
  StartSpotCheckRequestSchema,
  validateForFinalise,
} from './inspections';
import {
  INSPECTION_NUMBER_PATTERN,
  InspectionSchema,
  MAX_EXTRA_DEVIATIONS,
  MAX_NAME,
  MAX_PARTICIPANTS,
} from './schemas';
import type { Inspection, Template } from './schemas';

const template: Template = {
  id: 'tpl1',
  kind: 'final',
  name: 'Final inspection – RigiMill MG',
  modelCode: 'RMMG',
  revision: 2,
  status: 'published',
  sections: [
    {
      id: 's1',
      title: 'Loading area',
      items: [
        { id: 'i1', text: 'Light curtains - Correct height' },
        { id: 'i2', text: 'Pallet mover - Chains slack' },
      ],
    },
    {
      id: 's2',
      title: 'Electrical Cabinets',
      items: [
        { id: 'i3', text: 'Main Cabinet - Verify labeling' },
        { id: 'i4', text: 'Main Cabinet - AC set to 35°C' },
      ],
    },
  ],
  updatedAt: '2026-10-06T09:00:00.000Z',
  updatedBy: 'sam@modig.se',
};

function inspection(overrides: Partial<Inspection> = {}): Inspection {
  return {
    id: 'insp1',
    kind: 'final',
    number: 'FI-2026-0001',
    templateId: template.id,
    templateRevision: 2,
    templateSnapshot: snapshotTemplate(template),
    front: {
      machineName: 'RigiMill MG #7',
      modelCode: 'RMMG',
      serialNumber: 'SN-123',
      participants: ['Sam'],
      location: 'Kalmar, Sweden',
      date: '2026-10-07',
    },
    results: {},
    extraDeviations: [],
    state: 'in_progress',
    createdAt: '2026-10-07T08:00:00.000Z',
    createdBy: 'sam@modig.se',
    updatedAt: '2026-10-07T08:00:00.000Z',
    updatedBy: 'sam@modig.se',
    ...overrides,
  };
}

describe('formatInspectionNumber', () => {
  it('pads the yearly sequence to four digits', () => {
    expect(formatInspectionNumber(2026, 42)).toBe('FI-2026-0042');
    expect(formatInspectionNumber(2026, 12345)).toBe('FI-2026-12345');
  });

  it('numbers quality checks in a series of their own, QC-', () => {
    expect(formatInspectionNumber(2026, 7, 'quality')).toBe('QC-2026-0007');
    expect(formatInspectionNumber(2026, 7, 'final')).toBe('FI-2026-0007');
  });

  it('reads a number back, either series', () => {
    expect(parseInspectionNumber('QC-2026-0007')).toEqual({
      kind: 'quality',
      year: 2026,
      sequence: 7,
    });
    expect(parseInspectionNumber('FI-2027-12345')).toEqual({
      kind: 'final',
      year: 2027,
      sequence: 12345,
    });
    expect(parseInspectionNumber('XX-2026-0001')).toBeNull();
  });

  it('numbers spot checks in a third series, SC-', () => {
    expect(formatInspectionNumber(2026, 7, 'spot')).toBe('SC-2026-0007');
    expect(parseInspectionNumber('SC-2026-0007')).toEqual({
      kind: 'spot',
      year: 2026,
      sequence: 7,
    });
    expect(INSPECTION_NUMBER_PATTERN.test('SC-2026-0007')).toBe(true);
    expect(INSPECTION_NUMBER_PATTERN.test('SC-2026-7')).toBe(false);
  });

  it('orders numbers the newest first: by year, then by sequence as a number', () => {
    const numbers = ['SC-2026-0009', 'SC-2027-0001', 'SC-2026-12345', 'SC-2026-0010', ''];
    expect([...numbers].sort(compareNumbersDescending)).toEqual([
      'SC-2027-0001',
      'SC-2026-12345',
      'SC-2026-0010',
      'SC-2026-0009',
      '',
    ]);
  });
});

/** A spot check on a machine: no checklist, only what was found. */
function spotCheck(overrides: Partial<Inspection> = {}): Inspection {
  return inspection({
    kind: 'spot',
    number: 'SC-2026-0001',
    ...SPOT_CHECK_TEMPLATE,
    templateSnapshot: spotCheckSnapshot(),
    machineRef: 'machine1',
    ...overrides,
  });
}

describe('a spot check', () => {
  it('is an inspection without a checklist, and says so', () => {
    const check = InspectionSchema.parse(
      spotCheck({ front: { ...inspection().front, location: '', about: 'Cable routing' } }),
    );
    expect(check.templateSnapshot).toEqual({ name: 'Spot check', sections: [] });
    expect(check.front.about).toBe('Cable routing');
    expect(hasChecklist(check)).toBe(false);
    expect(hasChecklist(inspection())).toBe(true);
    expect(hasChecklist(inspection({ kind: 'quality' }))).toBe(true);
    expect(inspectionProgress(check)).toMatchObject({ filled: 0, total: 0 });
  });

  it('is started with its machine, and what was looked at in a line', () => {
    expect(
      StartSpotCheckRequestSchema.parse({ kind: 'spot', machineId: 'machine1', about: ' Doors ' }),
    ).toEqual({ kind: 'spot', machineId: 'machine1', about: 'Doors' });
    expect(StartSpotCheckRequestSchema.safeParse({ kind: 'spot' }).success).toBe(false);
    expect(
      StartSpotCheckRequestSchema.safeParse({ kind: 'final', machineId: 'machine1' }).success,
    ).toBe(false);
    expect(
      StartSpotCheckRequestSchema.safeParse({
        kind: 'spot',
        machineId: 'machine1',
        about: 'x'.repeat(201),
      }).success,
    ).toBe(false);
  });

  it('numbers its findings as deviations, each with its title and description', () => {
    const check = spotCheck({
      extraDeviations: [
        { id: 'x1', description: 'Hose chafes', comment: 'Behind the cabinet', severity: 'major' },
        { id: 'x2', description: 'Screw missing', severity: 'minor' },
      ],
    });
    expect(
      deriveDeviations(check).map(({ number, key, text, comment }) => [number, key, text, comment]),
    ).toEqual([
      ['D-01', 'x1', 'Hose chafes', 'Behind the cabinet'],
      ['D-02', 'x2', 'Screw missing', ''],
    ]);
  });

  it('can be finalised with nothing found; a finding needs its title, the front page nothing', () => {
    const blank = { ...inspection().front, machineName: '', serialNumber: '' };
    expect(validateForFinalise(spotCheck({ front: blank }))).toEqual([]);
    const issues = validateForFinalise(
      spotCheck({
        front: blank,
        extraDeviations: [
          { id: 'x1', description: 'Hose chafes', severity: 'major' },
          { id: 'x2', description: '  ', comment: 'Something here', severity: 'minor' },
        ],
      }),
    );
    expect(issues).toEqual([
      { message: 'Finding D-02 needs a title.', target: { kind: 'extra', extraId: 'x2' } },
    ]);
  });

  it('carries what a list shows in its summary; other kinds carry none', () => {
    const summary = {
      id: 'insp1',
      kind: 'spot',
      number: 'SC-2026-0001',
      templateId: 'spotcheck',
      templateRevision: 1,
      templateName: 'Spot check',
      machineName: 'Magellan#3',
      modelCode: 'RMMG',
      serialNumber: '2027',
      date: '2026-12-09',
      state: 'in_progress',
      filled: 0,
      total: 0,
      nokCount: 0,
      okCount: 0,
      updatedAt: '2026-12-09T08:00:00.000Z',
      updatedBy: 'sam@modig.se',
      spot: {
        about: 'Cable routing',
        findings: 2,
        photos: ['img1', 'img2'],
        createdAt: '2026-12-09T08:00:00.000Z',
        createdBy: 'sam@modig.se',
      },
    };
    expect(InspectionSummarySchema.parse(summary).spot?.findings).toBe(2);
    const { spot: _spot, ...final } = summary;
    expect(InspectionSummarySchema.parse({ ...final, kind: 'final' }).spot).toBeUndefined();
    expect(
      InspectionSummarySchema.safeParse({
        ...summary,
        spot: { ...summary.spot, photos: ['a', 'b', 'c', 'd', 'e'].map((id) => `img${id}`) },
      }).success,
    ).toBe(false);
  });
});

describe('snapshotTemplate', () => {
  it('freezes name and sections', () => {
    const snap = snapshotTemplate(template);
    expect(snap).toEqual({ name: template.name, sections: template.sections });
  });

  it('names a final inspection after its machine template', () => {
    expect(snapshotTemplate({ ...template, name: 'Mill-Ex2' }).name).toBe(
      'Final inspection – Mill-Ex2',
    );
    expect(snapshotTemplate({ ...template, name: '' }).name).toBe('Final inspection');
  });

  it('fits the title of a name of the full length', () => {
    // The title is longer than the name; held to the same length, the copy could not be read.
    const named = { ...template, name: 'n'.repeat(MAX_NAME) };
    const snapshot = snapshotTemplate(named);
    expect(snapshot.name.length).toBeGreaterThan(MAX_NAME);
    expect(InspectionSchema.safeParse(inspection({ templateSnapshot: snapshot })).success).toBe(
      true,
    );
  });

  it('keeps a quality check’s front page and its rows’ how, references, time and pictures', () => {
    const qualityCheck: Template = {
      ...template,
      id: 'qc1',
      kind: 'quality',
      parentId: template.id,
      name: 'Quality check – Pre start up',
      quality: {
        name: 'Pre start up',
        department: 'Quality',
      },
      sections: [
        {
          id: 'q1',
          title: 'Safety features',
          items: [
            {
              id: 'r1',
              text: 'Safety decals on balancing tubes',
              how: 'Visible, not turned inward.',
              references: ['ISO 12100'],
              timeHours: 0.2,
              guide: {
                description: 'Both tubes.',
                images: [{ imageId: 'img1', annotations: [], verdict: 'bad' }],
              },
            },
          ],
        },
      ],
    };
    const snap = snapshotTemplate(qualityCheck);
    expect(snap).toEqual({
      name: 'Quality check – Pre start up',
      quality: qualityCheck.quality,
      sections: qualityCheck.sections,
    });
    // A copy: changing the template's front page later changes nothing in the check.
    qualityCheck.quality!.department = 'Assembly';
    expect(snap.quality?.department).toBe('Quality');
  });

  it('gives a final inspection no quality front page', () => {
    expect('quality' in snapshotTemplate(template)).toBe(false);
  });

  it('is a deep copy: later template edits never reach the inspection', () => {
    const live = JSON.parse(JSON.stringify(template)) as Template;
    const snap = snapshotTemplate(live);
    live.sections[0]!.items[0]!.text = 'Reworded';
    live.sections[0]!.items.push({ id: 'i9', text: 'New row' });
    expect(snap.sections[0]!.items.map((i) => i.text)).toEqual([
      'Light curtains - Correct height',
      'Pallet mover - Chains slack',
    ]);
  });
});

describe('deriveDeviations', () => {
  it('lists NOK rows in checklist order, then extra deviations, numbered D-01…', () => {
    const devs = deriveDeviations(
      inspection({
        results: {
          i4: { status: 'NOK', comment: 'Set to 30', severity: 'major', resp: 'Electrical' },
          i1: { status: 'NOK' },
          i2: { status: 'OK', comment: 'fine' },
          i3: { status: 'NA' },
        },
        extraDeviations: [
          { id: 'x1', description: 'Scratch on outer sheet', severity: 'minor', resp: 'Assembly' },
        ],
      }),
    );
    expect(devs.map((d) => [d.number, d.ref, d.kind, d.key])).toEqual([
      ['D-01', '1.a', 'row', 'i1'],
      ['D-02', '2.b', 'row', 'i4'],
      ['D-03', EXTRA_DEVIATION_REF, 'extra', 'x1'],
    ]);
    expect(devs[0]).toMatchObject({
      severity: 'minor',
      comment: '',
      resp: '',
      sectionTitle: 'Loading area',
    });
    expect(devs[1]).toMatchObject({
      text: 'Main Cabinet - AC set to 35°C',
      comment: 'Set to 30',
      severity: 'major',
      resp: 'Electrical',
    });
    expect(devs[2]).toMatchObject({
      itemId: null,
      text: 'Scratch on outer sheet',
      sectionTitle: '',
    });
  });

  it('gives an extra finding the section it was found in, while the checklist has it', () => {
    const [sectionId, title] = ['s2', 'Electrical Cabinets'];
    const devs = deriveDeviations(
      inspection({
        extraDeviations: [
          { id: 'x1', sectionId, description: 'Loose cable', severity: 'minor' },
          { id: 'x2', sectionId: 'gone', description: 'Dent', severity: 'minor' },
          { id: 'x3', description: 'Manual missing', severity: 'minor' },
        ],
      }),
    );
    expect(devs.map((d) => [d.key, d.sectionId, d.sectionTitle, d.ref])).toEqual([
      ['x1', sectionId, title, EXTRA_DEVIATION_REF],
      // Its section was removed from the check's checklist: a general finding again.
      ['x2', undefined, '', EXTRA_DEVIATION_REF],
      ['x3', undefined, '', EXTRA_DEVIATION_REF],
    ]);
    expect(extraFindingPlace(title)).toBe(`Extra finding · ${title}`);
    expect(extraFindingPlace('  ')).toBe('Extra finding');
  });

  it('is empty when nothing is NOK', () => {
    expect(deriveDeviations(inspection({ results: { i1: { status: 'OK' } } }))).toEqual([]);
  });

  it('ignores results for ids that are not in the snapshot', () => {
    expect(deriveDeviations(inspection({ results: { ghost: { status: 'NOK' } } }))).toEqual([]);
  });
});

describe('inspectionProgress', () => {
  it('counts filled, OK and NOK rows', () => {
    expect(
      inspectionProgress(
        inspection({
          results: {
            i1: { status: 'OK' },
            i2: { status: 'NOK' },
            i3: { comment: 'no status yet' },
          },
        }),
      ),
    ).toEqual({ total: 4, filled: 2, ok: 1, nok: 1 });
  });
});

describe('validateForFinalise', () => {
  it('passes when every row has a status and the front page names the machine', () => {
    const all = {
      i1: { status: 'OK' },
      i2: { status: 'OK' },
      i3: { status: 'NA' },
      i4: { status: 'NOK' },
    } as const;
    expect(validateForFinalise(inspection({ results: all }))).toEqual([]);
  });

  it('lists every row without a status by ref, plus front page and extra deviation gaps', () => {
    const issues = validateForFinalise(
      inspection({
        front: { ...inspection().front, serialNumber: ' ' },
        results: { i1: { status: 'OK' }, i3: { status: 'NA' } },
        extraDeviations: [{ id: 'x1', description: '', severity: 'minor' }],
      }),
    );
    expect(issues.map((i) => i.message)).toEqual([
      'The front page needs a serial number.',
      'Row 1.b has no status.',
      'Row 2.b has no status.',
      'Deviation D-01 needs a description.',
    ]);
    expect(issues[1]!.target).toEqual({ kind: 'row', sectionId: 's1', itemId: 'i2' });
    expect(issues[3]!.target).toEqual({ kind: 'extra', extraId: 'x1' });
  });

  it('asks a quality check for its Machine ID and serial number, as a final inspection', () => {
    const check = inspection({
      kind: 'quality',
      front: { ...inspection().front, machineName: ' ', serialNumber: '' },
      results: { i1: { status: 'OK' }, i2: { status: 'OK' }, i3: { status: 'OK' } },
    });
    const messages = [
      'The front page needs a Machine ID.',
      'The front page needs a serial number.',
      'Row 2.b has no status.',
    ];
    expect(validateForFinalise(check).map((issue) => issue.message)).toEqual(messages);
    expect(validateForFinalise(check)[0]?.target).toEqual({ kind: 'front', field: 'machineName' });
    expect(validateForFinalise({ ...check, kind: 'final' }).map((issue) => issue.message)).toEqual(
      messages,
    );
  });
});

describe('request schemas', () => {
  it('create needs a template, Machine ID and serial number', () => {
    const front = {
      machineName: ' ',
      serialNumber: 'SN',
      participants: [],
      location: 'Kalmar, Sweden',
      date: '2026-10-07',
    };
    expect(CreateInspectionRequestSchema.safeParse({ templateId: 'tpl1', front }).success).toBe(
      false,
    );
    expect(
      CreateInspectionRequestSchema.parse({
        templateId: 'tpl1',
        front: { ...front, machineName: ' RM #7 ' },
      }).front.machineName,
    ).toBe('RM #7');
  });

  it('starting a quality check needs a Machine ID and a serial number', () => {
    const front = {
      machineName: ' Magellan#1 ',
      serialNumber: ' RM-016 ',
      participants: ['Sam'],
      date: '2026-11-06',
    };
    expect(StartQualityCheckRequestSchema.parse({ templateId: 'qc1', front }).front).toEqual({
      ...front,
      machineName: 'Magellan#1',
      serialNumber: 'RM-016',
    });
    const noId = StartQualityCheckRequestSchema.safeParse({
      templateId: 'qc1',
      front: { ...front, machineName: '' },
    });
    expect(noId.error?.issues[0]).toMatchObject({
      path: ['front', 'machineName'],
      message: 'Machine ID is required',
    });
    expect(
      StartQualityCheckRequestSchema.safeParse({
        templateId: 'qc1',
        front: { ...front, serialNumber: ' ' },
      }).success,
    ).toBe(false);
    expect(
      StartQualityCheckRequestSchema.safeParse({
        templateId: 'qc1',
        front: { ...front, date: '6 Nov' },
      }).success,
    ).toBe(false);
  });

  it('holds a sent date to 2000–2099, and what one save may carry to a bound', () => {
    const draft = InspectionDraftInputSchema.parse(inspection());
    const withDate = (date: string) =>
      InspectionDraftInputSchema.safeParse({ ...draft, front: { ...draft.front, date } });
    expect(withDate('2099-12-31').success).toBe(true);
    for (const date of ['9999-12-31', '0026-11-05', '1999-12-31']) {
      expect(withDate(date).error?.issues[0], date).toMatchObject({
        path: ['front', 'date'],
        message: 'Pick a date in 2000–2099',
      });
    }
    const front = { machineName: 'M', serialNumber: 'S', participants: [], date: '9999-12-31' };
    expect(StartQualityCheckRequestSchema.safeParse({ templateId: 'qc1', front }).success).toBe(
      false,
    );
    expect(
      CreateInspectionRequestSchema.safeParse({
        templateId: 'tpl1',
        front: { ...front, location: '' },
      }).success,
    ).toBe(false);
    // A stored date is read as it is: a document written before the bound stays readable.
    expect(
      InspectionSchema.safeParse(
        inspection({ front: { ...draft.front, modelCode: 'RMMG', date: '9999-12-31' } }),
      ).success,
    ).toBe(true);

    const extra = { id: 'x', description: 'Loose cable', severity: 'minor' };
    const extras = (count: number) =>
      Array.from({ length: count }, (_, index) => ({ ...extra, id: `x${index}` }));
    expect(
      InspectionDraftInputSchema.safeParse({
        ...draft,
        extraDeviations: extras(MAX_EXTRA_DEVIATIONS),
      }).success,
    ).toBe(true);
    expect(
      InspectionDraftInputSchema.safeParse({
        ...draft,
        extraDeviations: extras(MAX_EXTRA_DEVIATIONS + 1),
      }).success,
    ).toBe(false);
    expect(
      InspectionDraftInputSchema.safeParse({
        ...draft,
        front: {
          ...draft.front,
          participants: Array.from({ length: MAX_PARTICIPANTS + 1 }, () => 'A'),
        },
      }).success,
    ).toBe(false);
  });

  it('draft input keeps only client-owned fields', () => {
    const full = inspection({ state: 'finalised', number: 'FI-2026-9999' });
    const parsed = InspectionDraftInputSchema.parse(full);
    expect(Object.keys(parsed).sort()).toEqual(['extraDeviations', 'front', 'results']);
    expect('modelCode' in parsed.front).toBe(false);
  });
});

describe('deviation photos', () => {
  const photo = {
    imageId: 'img1',
    annotations: [{ kind: 'arrow' as const, points: [0.1, 0.1, 0.5, 0.5], color: '#E02424' }],
    renderedImageId: 'img1r',
  };

  it('carries the photos of NOK rows and extra deviations', () => {
    const devs = deriveDeviations(
      inspection({
        results: { i2: { status: 'NOK', photos: [photo] } },
        extraDeviations: [
          {
            id: 'x1',
            description: 'Dent',
            severity: 'minor',
            photos: [photo, { imageId: 'img2', annotations: [] }],
          },
        ],
      }),
    );
    expect(devs.map((d) => d.photos.length)).toEqual([1, 2]);
    expect(devs[0]!.photos[0]).toEqual(photo);
  });

  it('gives deviations without photos an empty list', () => {
    expect(deriveDeviations(inspection({ results: { i1: { status: 'NOK' } } }))[0]!.photos).toEqual(
      [],
    );
  });

  it('caps photos per deviation', () => {
    const three = [photo, photo, photo];
    expect(
      InspectionDraftInputSchema.safeParse({
        ...InspectionDraftInputSchema.parse(inspection()),
        results: { i1: { status: 'NOK', photos: three } },
      }).success,
    ).toBe(false);
  });
});
