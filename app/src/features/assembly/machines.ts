/**
 * The Instructions page's machines: each machine model that has assembly instructions to read,
 * with its machine template's name and picture and its published instructions.
 */
import { machineTemplateName, type MachineModel, type TemplateSummary } from '@modig/shared';
import { modelName } from '../../lib/useSettings';
import { assemblyInstructions, machineTemplateOf } from '../templates/queries';

export type InstructionMachine = {
  modelCode: string;
  /** The model's name from the settings (its code while they load, or when it is not there). */
  modelName: string;
  /** What the machine is called (`machineName`): its machine template's name, else its model's. */
  name: string;
  /** The machine template's cover photo, if the model has a template with one. */
  coverImageId: string | undefined;
  /** The model's machine template, where the instructions are written; none for an older model. */
  templateId: string | undefined;
  /** Its published instructions, by name. */
  instructions: TemplateSummary[];
  /** Of all of them together. */
  steps: number;
  minutes: number;
  /** The last edit among them, and who made it. */
  updatedAt: string;
  updatedBy: string;
};

const byName = new Intl.Collator('sv', { sensitivity: 'base', numeric: true });

/** An instruction's name as it is read: the published revision's. */
export function instructionName(instruction: TemplateSummary): string {
  return (instruction.publishedName ?? instruction.name).trim() || 'Untitled assembly instruction';
}

/**
 * The machines with instructions to read, by name. What is read is what is published: a draft is
 * its author's until then, and a model with only drafts is not listed.
 */
export function instructionMachines(
  list: readonly TemplateSummary[],
  models: readonly MachineModel[] | undefined,
): InstructionMachine[] {
  const byModel = new Map<string, TemplateSummary[]>();
  for (const instruction of assemblyInstructions(list)) {
    if (instruction.publishedRevision === null) continue;
    byModel.set(instruction.modelCode, [
      ...(byModel.get(instruction.modelCode) ?? []),
      instruction,
    ]);
  }
  return [...byModel]
    .map(([modelCode, instructions]): InstructionMachine => {
      const template = machineTemplateOf(list, modelCode);
      const model = modelName(models, modelCode);
      const latest = instructions.reduce((a, b) => (b.updatedAt > a.updatedAt ? b : a));
      return {
        modelCode,
        modelName: model,
        name: machineTemplateName(template?.name ?? '') || model,
        coverImageId: template?.coverImageId,
        templateId: template?.id,
        instructions: [...instructions].sort((a, b) =>
          byName.compare(instructionName(a), instructionName(b)),
        ),
        steps: instructions.reduce((sum, instruction) => sum + instruction.itemCount, 0),
        minutes: instructions.reduce(
          (sum, instruction) => sum + (instruction.totalMinutes ?? 0),
          0,
        ),
        updatedAt: latest.updatedAt,
        updatedBy: latest.updatedBy,
      };
    })
    .sort((a, b) => byName.compare(a.name, b.name) || a.modelCode.localeCompare(b.modelCode));
}

/**
 * What a model's machine is called where its instructions are read: its machine template's name
 * (without the "Final inspection –" of a template named when it was only that), else its model's.
 */
export function machineName(
  list: readonly TemplateSummary[],
  models: readonly MachineModel[] | undefined,
  modelCode: string,
): string {
  return (
    machineTemplateName(machineTemplateOf(list, modelCode)?.name ?? '') ||
    modelName(models, modelCode)
  );
}

/** One machine's entry, by its model's code (codes compare without regard to case). */
export function instructionMachine(
  machines: readonly InstructionMachine[],
  modelCode: string,
): InstructionMachine | undefined {
  const code = modelCode.toLowerCase();
  return machines.find((machine) => machine.modelCode.toLowerCase() === code);
}

/** A machine's instructions by name: "Base frame, Gantry". */
export function machineInstructionNames(machine: InstructionMachine): string {
  return machine.instructions.map(instructionName).join(', ');
}

/** "1 instruction", "3 instructions". */
export function instructionCountText(count: number): string {
  return count === 1 ? '1 instruction' : `${count} instructions`;
}

/** "1 step", "212 steps". */
export function stepCountText(count: number): string {
  return count === 1 ? '1 step' : `${count} steps`;
}
