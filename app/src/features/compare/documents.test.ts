import type { TemplateSummary } from '@modig/shared';
import { describe, expect, it } from 'vitest';
import { compareGroups, editorHref } from './documents';
import { compareHref } from './links';

const summary = (overrides: Partial<TemplateSummary>): TemplateSummary => ({
  id: 'id',
  kind: 'final',
  name: 'RigiMill MG',
  modelCode: 'RMMG',
  publishedRevision: 1,
  publishedName: 'RigiMill MG',
  publishedModelCode: 'RMMG',
  draftRevision: 2,
  hasUnpublishedChanges: false,
  itemCount: 3,
  sectionTitles: ['Frame'],
  updatedAt: '2026-12-01T08:00:00.000Z',
  updatedBy: 'boss@modig.se',
  ...overrides,
});

const MODELS = [
  { code: 'RMMG', name: 'RigiMill MG' },
  { code: 'IM', name: 'IM8' },
];

describe('compareGroups', () => {
  it('groups documents by machine: final inspections, quality checks in their order, instructions', () => {
    const templates = [
      summary({ id: 'asm', kind: 'assembly', name: 'RMMG build' }),
      summary({
        id: 'qc2',
        kind: 'quality',
        parentId: 'mg',
        name: 'Quality check – B',
        position: 1,
      }),
      summary({
        id: 'qc1',
        kind: 'quality',
        parentId: 'mg',
        name: 'Quality check – Z',
        position: 0,
      }),
      // The machine template itself has nothing to compare.
      summary({ id: 'mg', kind: 'machine', publishedRevision: null }),
      summary({ id: 'fi2', parentId: 'mg', name: 'Start-up' }),
      summary({ id: 'fi1', parentId: 'mg' }),
      summary({ id: 'fi3', parentId: 'mg', name: '' }),
      summary({ id: 'im-asm', kind: 'assembly', name: '', modelCode: 'IM' }),
    ];
    expect(compareGroups(templates, MODELS)).toEqual([
      {
        key: 'IM',
        label: 'IM8',
        documents: [{ id: 'im-asm', label: 'Untitled assembly instruction' }],
      },
      {
        key: 'RMMG',
        label: 'RigiMill MG',
        documents: [
          { id: 'fi3', label: 'Untitled final inspection' },
          { id: 'fi1', label: 'Final inspection – RigiMill MG' },
          { id: 'fi2', label: 'Final inspection – Start-up' },
          { id: 'qc1', label: 'Quality check – Z' },
          { id: 'qc2', label: 'Quality check – B' },
          { id: 'asm', label: 'RMMG build' },
        ],
      },
    ]);
  });

  it('groups a general card’s documents under the card, after the models', () => {
    const general = { modelCode: undefined, parentId: 'cmm' };
    const templates = [
      summary({ id: 'cmm', kind: 'machine', name: 'CMM', modelCode: undefined }),
      summary({ id: 'g-asm', kind: 'assembly', name: 'Probe calibration', ...general }),
      summary({ id: 'g-qc', kind: 'quality', name: 'Quality check – Probe', ...general }),
      summary({ id: 'asm', kind: 'assembly', name: 'RMMG build' }),
    ];
    expect(compareGroups(templates, MODELS)).toEqual([
      { key: 'RMMG', label: 'RigiMill MG', documents: [{ id: 'asm', label: 'RMMG build' }] },
      {
        key: 'general:cmm',
        label: 'CMM (General)',
        documents: [
          { id: 'g-qc', label: 'Quality check – Probe' },
          { id: 'g-asm', label: 'Probe calibration' },
        ],
      },
    ]);
  });

  it('leaves out a machine template: it holds documents and is none', () => {
    const holder = summary({ id: 'mg', kind: 'machine', publishedRevision: null, itemCount: 0 });
    expect(compareGroups([holder], MODELS)).toEqual([]);
  });
});

describe('links', () => {
  it('opens a document in its editor', () => {
    const machine = summary({ id: 'mg', kind: 'machine' });
    const final = summary({ id: 'fi', parentId: 'mg' });
    const check = summary({ id: 'qc', kind: 'quality', parentId: 'mg' });
    const instruction = summary({ id: 'asm', kind: 'assembly' });
    const all = [machine, final, check, instruction];
    expect(editorHref(all, final)).toBe('/templates/mg/final-inspections/fi');
    // One from before final inspections were kept under a machine template is looked up.
    expect(editorHref(all, summary({ id: 'old' }))).toBe('/templates/old');
    expect(editorHref(all, check)).toBe('/templates/mg/quality-checks/qc');
    expect(editorHref(all, instruction)).toBe('/templates/mg/assembly/asm');
    // A model without a machine template yet: where the instruction is read.
    expect(editorHref([instruction], instruction)).toBe('/assembly/asm');
  });

  it('addresses a comparison', () => {
    expect(compareHref()).toBe('/compare');
    expect(compareHref('asm')).toBe('/compare/asm');
    expect(compareHref('asm', 2, 'draft')).toBe('/compare/asm?from=2&to=draft');
    expect(compareHref('asm', 1, 2)).toBe('/compare/asm?from=1&to=2');
  });
});
