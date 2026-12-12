import type { MachineModel, TemplateSummary } from '@modig/shared';
import { describe, expect, it } from 'vitest';
import { assemblyGeneralHref, assemblyModelHref } from '../templates/queries';
import {
  instructionCard,
  instructionCountText,
  instructionGroupLink,
  instructionMachine,
  instructionMachines,
  machineInstructionNames,
  stepCountText,
} from './machines';

function summary(patch: Partial<TemplateSummary>): TemplateSummary {
  return {
    id: 'Tmpl000000000001',
    kind: 'assembly',
    name: 'Base frame',
    modelCode: 'RMMG',
    publishedRevision: 1,
    publishedName: 'Base frame',
    publishedModelCode: 'RMMG',
    draftRevision: 2,
    hasUnpublishedChanges: false,
    itemCount: 10,
    totalMinutes: 90,
    updatedAt: '2026-11-05T08:00:00.000Z',
    updatedBy: 'anna@modig.se',
    ...patch,
  };
}

const MODELS: MachineModel[] = [
  { code: 'RMMG', name: 'RigiMill MG' },
  { code: 'MILLEX', name: 'Mill-Ex' },
  { code: 'HHV3', name: 'HHV 3' },
];

/** RigiMill MG's machine template with a picture, Mill-Ex's named by hand; the HHV has none. */
const TEMPLATES = [
  summary({
    id: 'machineRmmg',
    kind: 'machine',
    name: 'Final inspection – RigiMill MG',
    coverImageId: 'cover1',
  }),
  summary({ id: 'machineMillex', kind: 'machine', name: 'Mill-Ex2', modelCode: 'MILLEX' }),
  // A final inspection under it names no machine.
  summary({ id: 'finalRmmg', kind: 'final', parentId: 'machineRmmg', name: 'Start-up' }),
];

describe('instructionMachines', () => {
  const list = [
    ...TEMPLATES,
    summary({ id: 'i1', name: 'Tool magazine 24', publishedName: 'Tool magazine 24' }),
    summary({
      id: 'i2',
      itemCount: 4,
      totalMinutes: 30,
      updatedAt: '2026-12-01T08:00:00.000Z',
      updatedBy: 'sam@modig.se',
    }),
    // A draft never published is its author's: not read yet.
    summary({ id: 'i3', name: 'Gantry', publishedRevision: null, publishedName: null }),
    summary({ id: 'i4', name: 'HHV-3 24-Tools scheme', publishedName: null, modelCode: 'HHV3' }),
    // A quality check is no instruction.
    summary({ id: 'q1', kind: 'quality', parentId: 'machineMillex', modelCode: 'MILLEX' }),
  ];
  const machines = instructionMachines(list, MODELS);

  it('lists the machines with published instructions, by name', () => {
    expect(machines.map((machine) => machine.name)).toEqual(['HHV 3', 'RigiMill MG']);
  });

  it('takes the name and picture of the machine template, without "Final inspection –"', () => {
    expect(instructionMachine(machines, 'RMMG')).toMatchObject({
      modelCode: 'RMMG',
      modelName: 'RigiMill MG',
      name: 'RigiMill MG',
      coverImageId: 'cover1',
      templateId: 'machineRmmg',
    });
    // A model without a machine template goes by its model's name, without a picture.
    const hhv = instructionMachine(machines, 'hhv3');
    expect(hhv).toMatchObject({ name: 'HHV 3', modelName: 'HHV 3' });
    expect(hhv?.coverImageId).toBeUndefined();
    expect(hhv?.templateId).toBeUndefined();
  });

  it('holds the published instructions by name, with their steps, time and last edit', () => {
    const machine = instructionMachine(machines, 'RMMG')!;
    expect(machine.instructions.map((instruction) => instruction.id)).toEqual(['i2', 'i1']);
    expect(machineInstructionNames(machine)).toBe('Base frame, Tool magazine 24');
    expect(machine).toMatchObject({
      steps: 14,
      minutes: 120,
      updatedAt: '2026-12-01T08:00:00.000Z',
      updatedBy: 'sam@modig.se',
    });
  });

  it('reads an instruction by its published name, not its draft’s', () => {
    const renamed = instructionMachines(
      [summary({ name: 'Base frame (new)', publishedName: 'Base frame' })],
      MODELS,
    );
    expect(machineInstructionNames(renamed[0]!)).toBe('Base frame');
  });

  it('has no machine for a model with only drafts, or none at all', () => {
    expect(instructionMachine(machines, 'MILLEX')).toBeUndefined();
    expect(instructionMachine(machines, 'NOSUCH')).toBeUndefined();
    expect(instructionMachines([], MODELS)).toEqual([]);
  });

  it('goes by the model’s code while the settings load', () => {
    expect(instructionMachines([summary({ modelCode: 'HHV3' })], undefined)[0]?.name).toBe('HHV3');
  });
});

describe('general cards', () => {
  // CMM: a general card, no model's; its instructions are under it.
  const card = summary({ id: 'cardCmm', kind: 'machine', name: 'CMM', modelCode: undefined });
  const general = (patch: Partial<TemplateSummary>) =>
    summary({ parentId: 'cardCmm', modelCode: undefined, publishedModelCode: null, ...patch });
  const list = [
    ...TEMPLATES,
    card,
    summary({ id: 'i1' }),
    general({ id: 'g1', name: 'Probe calibration', publishedName: 'Probe calibration' }),
    general({ id: 'g2', name: 'Draft', publishedRevision: null, publishedName: null }),
    // An instruction whose card is gone is not listed.
    general({ id: 'g3', parentId: 'cardGone' }),
  ];
  const machines = instructionMachines(list, MODELS);

  it('lists a card with published instructions after the machines, as General', () => {
    expect(machines.map((machine) => machine.name)).toEqual(['RigiMill MG', 'CMM']);
    const cmm = instructionCard(machines, 'cardCmm');
    expect(cmm).toMatchObject({
      key: 'general:cardCmm',
      modelCode: undefined,
      modelName: 'General',
      templateId: 'cardCmm',
      href: '/assembly/general/cardCmm',
    });
    expect(cmm?.instructions.map((instruction) => instruction.id)).toEqual(['g1']);
    // Its instructions are no model's.
    expect(instructionMachine(machines, 'RMMG')?.instructions.map(({ id }) => id)).toEqual(['i1']);
  });

  it('leads back to the card from one of its instructions', () => {
    expect(instructionGroupLink(list, MODELS, { parentId: 'cardCmm' })).toEqual({
      to: assemblyGeneralHref('cardCmm'),
      label: 'CMM',
    });
  });
});

describe('instructionGroupLink', () => {
  it('names the machine template’s name, else the model’s', () => {
    const label = (list: TemplateSummary[], modelCode: string) =>
      instructionGroupLink(list, MODELS, { modelCode }).label;
    expect(label(TEMPLATES, 'RMMG')).toBe('RigiMill MG');
    expect(label(TEMPLATES, 'MILLEX')).toBe('Mill-Ex2');
    expect(label(TEMPLATES, 'HHV3')).toBe('HHV 3');
    expect(label([summary({ kind: 'final', name: 'Final inspection' })], 'RMMG')).toBe(
      'RigiMill MG',
    );
    expect(instructionGroupLink(TEMPLATES, MODELS, { modelCode: 'RMMG' }).to).toBe(
      assemblyModelHref('RMMG'),
    );
  });
});

describe('the words and the address', () => {
  it('counts instructions and steps', () => {
    expect(instructionCountText(1)).toBe('1 instruction');
    expect(instructionCountText(3)).toBe('3 instructions');
    expect(stepCountText(1)).toBe('1 step');
    expect(stepCountText(212)).toBe('212 steps');
  });

  it('addresses a machine’s instructions by its model’s code', () => {
    expect(assemblyModelHref('RMMG')).toBe('/assembly/models/RMMG');
  });
});
