import type { TemplateSummary } from '@modig/shared';
import { describe, expect, it } from 'vitest';
import {
  finalInspectionHref,
  finalInspectionsHref,
  finalInspectionsOf,
  machineTemplateFor,
  machineTemplates,
  qualityCheckHref,
  qualityChecksHref,
  templateHref,
} from './queries';
import {
  finalInspectionNames,
  finalInspectionsByMachine,
  instructionsByMachine,
  lastEdited,
  qualityCheckNames,
  qualityChecksByMachine,
} from './qualityCheckList';

function summary(patch: Partial<TemplateSummary>): TemplateSummary {
  return {
    id: 'Tmpl000000000001',
    kind: 'final',
    name: 'Final inspection – RigiMill MG',
    modelCode: 'RMMG',
    publishedRevision: 1,
    publishedName: null,
    publishedModelCode: null,
    draftRevision: 2,
    hasUnpublishedChanges: false,
    itemCount: 0,
    updatedAt: '2026-11-05T08:00:00.000Z',
    updatedBy: 'anna@modig.se',
    ...patch,
  };
}

const front = (name: string) => ({
  name,
  department: 'Quality',
});

describe('qualityCheckNames', () => {
  it('lists the names, a never published one as a draft', () => {
    expect(
      qualityCheckNames([
        summary({ kind: 'quality', quality: front('Frame'), publishedRevision: null }),
        summary({ kind: 'quality', quality: front('Pre start up') }),
      ]),
    ).toBe('Frame (draft), Pre start up');
    // Without a name on its front page, its title; without either, "Untitled".
    expect(
      qualityCheckNames([
        summary({ kind: 'quality', name: 'Quality check – Run in', quality: front(' ') }),
        summary({ kind: 'quality', name: '', quality: undefined }),
      ]),
    ).toBe('Quality check – Run in, Untitled');
    expect(qualityCheckNames([])).toBe('');
  });
});

describe('qualityChecksByMachine', () => {
  it('groups the quality checks under their machine, leaving out the final templates', () => {
    const a = summary({ id: 'Qc00000000000001', kind: 'quality', parentId: 'MachineA00000001' });
    const b = summary({ id: 'Qc00000000000002', kind: 'quality', parentId: 'MachineA00000001' });
    const c = summary({ id: 'Qc00000000000003', kind: 'quality', parentId: 'MachineB00000001' });
    const byMachine = qualityChecksByMachine([summary({}), a, b, c]);
    expect([...byMachine.keys()]).toEqual(['MachineA00000001', 'MachineB00000001']);
    expect(byMachine.get('MachineA00000001')).toEqual([a, b]);
  });
});

const machine = (patch: Partial<TemplateSummary> = {}) =>
  summary({
    id: 'MachineA00000001',
    kind: 'machine',
    name: 'RigiMill MG',
    publishedRevision: null,
    ...patch,
  });

describe('final inspections under a machine template', () => {
  const a = summary({ id: 'Fi00000000000001', parentId: 'MachineA00000001', name: 'Start-up' });
  const b = summary({
    id: 'Fi00000000000002',
    parentId: 'MachineA00000001',
    name: 'Final inspection – RigiMill MG',
    publishedRevision: null,
  });
  const c = summary({ id: 'Fi00000000000003', parentId: 'MachineB00000001', name: ' ' });
  const check = summary({ id: 'Qc1', kind: 'quality', parentId: 'MachineA00000001' });
  const list = [machine(), machine({ id: 'MachineB00000001', modelCode: 'IM' }), a, b, c, check];

  it('are grouped under their machine template, several to one', () => {
    const byMachine = finalInspectionsByMachine(list);
    expect(byMachine.get('MachineA00000001')).toEqual([a, b]);
    expect(byMachine.get('MachineB00000001')).toEqual([c]);
    expect(finalInspectionsOf(list, 'MachineA00000001')).toEqual([a, b]);
    expect(finalInspectionsOf(list, 'Nothing')).toEqual([]);
  });

  it('are listed by name, without the words every title starts with', () => {
    expect(finalInspectionNames([a, b])).toBe('Start-up, RigiMill MG (draft)');
    expect(finalInspectionNames([c])).toBe('Untitled');
    expect(finalInspectionNames([])).toBe('');
  });

  it('leave the machine templates as the holders', () => {
    expect(machineTemplates(list).map((template) => template.id)).toEqual([
      'MachineA00000001',
      'MachineB00000001',
    ]);
  });

  it('count as an edit of their machine template', () => {
    const holder = machine({ updatedAt: '2026-11-01T08:00:00.000Z', updatedBy: 'boss@modig.se' });
    const edited = { ...a, updatedAt: '2026-12-02T08:00:00.000Z', updatedBy: 'sam@modig.se' };
    expect(lastEdited(holder, [edited, b])).toMatchObject({
      updatedAt: '2026-12-02T08:00:00.000Z',
      updatedBy: 'sam@modig.se',
    });
    expect(lastEdited(holder, [])).toBe(holder);
  });
});

describe('instructionsByMachine', () => {
  it('puts a model’s assembly instructions under its machine template', () => {
    const instruction = summary({ id: 'As1', kind: 'assembly', name: 'Base frame' });
    const other = summary({ id: 'As2', kind: 'assembly', modelCode: 'IM' });
    const final = summary({ id: 'Fi1', parentId: 'MachineA00000001' });
    const byMachine = instructionsByMachine([machine(), final, instruction, other]);
    expect([...byMachine.keys()]).toEqual(['MachineA00000001']);
    expect(byMachine.get('MachineA00000001')).toEqual([instruction]);
  });
});

describe('links', () => {
  it('lead to a machine template’s landing page, and to a document under it', () => {
    expect(templateHref(machine())).toBe('/templates/MachineA00000001/overview');
    expect(templateHref(summary({ id: 'Fi00000000000001', parentId: 'M0000000000001' }))).toBe(
      '/templates/M0000000000001/final-inspections/Fi00000000000001',
    );
    // One whose machine template is not known is looked up by its id.
    expect(templateHref(summary({}))).toBe('/templates/Tmpl000000000001');
    expect(
      templateHref(
        summary({ id: 'Qc00000000000001', kind: 'quality', parentId: 'M0000000000001' }),
      ),
    ).toBe('/templates/M0000000000001/quality-checks/Qc00000000000001');
    expect(templateHref(summary({ id: 'As1', kind: 'assembly' }))).toBe('/assembly/As1');
    expect(qualityChecksHref('M0000000000001')).toBe('/templates/M0000000000001/quality-checks');
    expect(qualityCheckHref('M', 'Q')).toBe('/templates/M/quality-checks/Q');
    expect(finalInspectionsHref('M')).toBe('/templates/M/final-inspections');
    expect(finalInspectionHref('M', 'F')).toBe('/templates/M/final-inspections/F');
  });

  it('take an address made for a final inspection to its machine template', () => {
    const holder = machine();
    const final = summary({ id: 'Old0000000000001', parentId: holder.id });
    const check = summary({ id: 'Qc1', kind: 'quality', parentId: holder.id });
    const list = [holder, final, check];
    expect(machineTemplateFor(list, holder.id)).toEqual({ template: holder, redirected: false });
    // A link from when a machine template and its final inspection were one document.
    expect(machineTemplateFor(list, final.id)).toEqual({ template: holder, redirected: true });
    expect(machineTemplateFor(list, check.id)).toBeNull();
    expect(machineTemplateFor(list, 'Nothing')).toBeNull();
  });
});
