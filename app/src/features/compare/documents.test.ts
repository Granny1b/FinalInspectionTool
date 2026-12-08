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
  it('groups documents by machine: final inspection, quality checks in their order, instructions', () => {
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
      summary({ id: 'mg' }),
      summary({ id: 'im-asm', kind: 'assembly', name: '', modelCode: 'IM' }),
    ];
    expect(compareGroups(templates, MODELS)).toEqual([
      {
        modelCode: 'IM',
        label: 'IM8',
        documents: [{ id: 'im-asm', label: 'Untitled assembly instruction' }],
      },
      {
        modelCode: 'RMMG',
        label: 'RigiMill MG',
        documents: [
          { id: 'mg', label: 'Final inspection – RigiMill MG' },
          { id: 'qc1', label: 'Quality check – Z' },
          { id: 'qc2', label: 'Quality check – B' },
          { id: 'asm', label: 'RMMG build' },
        ],
      },
    ]);
  });

  it('leaves out a machine template that has no final inspection yet', () => {
    const empty = summary({ id: 'mg', publishedRevision: null, itemCount: 0, sectionTitles: [] });
    expect(compareGroups([empty], MODELS)).toEqual([]);
  });
});

describe('links', () => {
  it('opens a document in its editor', () => {
    const machine = summary({ id: 'mg' });
    const check = summary({ id: 'qc', kind: 'quality', parentId: 'mg' });
    const instruction = summary({ id: 'asm', kind: 'assembly' });
    const all = [machine, check, instruction];
    expect(editorHref(all, machine)).toBe('/templates/mg');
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
