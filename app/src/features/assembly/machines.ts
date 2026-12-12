/**
 * The Instructions page's machines: each machine model that has assembly instructions to read,
 * with its machine template's name and picture and its published instructions; and each general
 * card ("CMM", "Pre-assembly") that has some of its own.
 */
import {
  GENERAL_LABEL,
  machineTemplateName,
  type MachineModel,
  type TemplateSummary,
} from '@modig/shared';
import { modelName } from '../../lib/useSettings';
import {
  assemblyGeneralHref,
  assemblyInstructions,
  assemblyModelHref,
  instructionHolder,
  machineTemplateOf,
} from '../templates/queries';

export type InstructionMachine = {
  /** Its model's code, or the general card's id ("general:{id}"): unique among them. */
  key: string;
  /** None for a general card. */
  modelCode: string | undefined;
  /** Where its instructions are read. */
  href: string;
  /**
   * The model's name from the settings (its code while they load, or when it is not there);
   * "General" for a general card.
   */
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
  const byCard = new Map<string, TemplateSummary[]>();
  for (const instruction of assemblyInstructions(list)) {
    if (instruction.publishedRevision === null) continue;
    const { modelCode, parentId } = instruction;
    if (modelCode !== undefined) {
      byModel.set(modelCode, [...(byModel.get(modelCode) ?? []), instruction]);
    } else if (parentId) {
      byCard.set(parentId, [...(byCard.get(parentId) ?? []), instruction]);
    }
  }
  const machines = [...byModel]
    .map(([modelCode, instructions]): InstructionMachine => {
      const template = machineTemplateOf(list, modelCode);
      const model = modelName(models, modelCode);
      return {
        key: modelCode,
        modelCode,
        href: assemblyModelHref(modelCode),
        modelName: model,
        name: machineTemplateName(template?.name ?? '') || model,
        coverImageId: template?.coverImageId,
        templateId: template?.id,
        ...totals(instructions),
      };
    })
    .sort((a, b) => byName.compare(a.name, b.name) || a.key.localeCompare(b.key));
  // A general card's are listed after the machines', and only while the card is there.
  const cards = [...byCard]
    .flatMap(([cardId, instructions]): InstructionMachine[] => {
      const card = list.find((template) => template.kind === 'machine' && template.id === cardId);
      if (!card) return [];
      return [
        {
          key: `general:${cardId}`,
          modelCode: undefined,
          href: assemblyGeneralHref(cardId),
          modelName: GENERAL_LABEL,
          name: card.name.trim() || 'Untitled',
          coverImageId: card.coverImageId,
          templateId: card.id,
          ...totals(instructions),
        },
      ];
    })
    .sort((a, b) => byName.compare(a.name, b.name) || a.key.localeCompare(b.key));
  return [...machines, ...cards];
}

/** A machine's or general card's instructions, by name, with their steps, time and last edit. */
function totals(instructions: TemplateSummary[]) {
  const latest = instructions.reduce((a, b) => (b.updatedAt > a.updatedAt ? b : a));
  return {
    instructions: [...instructions].sort((a, b) =>
      byName.compare(instructionName(a), instructionName(b)),
    ),
    steps: instructions.reduce((sum, instruction) => sum + instruction.itemCount, 0),
    minutes: instructions.reduce((sum, instruction) => sum + (instruction.totalMinutes ?? 0), 0),
    updatedAt: latest.updatedAt,
    updatedBy: latest.updatedBy,
  };
}

/**
 * The way back from an instruction to its machine's instructions: what a model's machine is
 * called (its machine template's name, without the "Final inspection –" of a template named when
 * it was only that, else its model's), or its general card's name.
 */
export function instructionGroupLink(
  list: readonly TemplateSummary[],
  models: readonly MachineModel[] | undefined,
  instruction: Pick<TemplateSummary, 'modelCode' | 'parentId'>,
): { to: string; label: string } {
  const { modelCode, parentId } = instruction;
  if (modelCode === undefined) {
    const card = parentId ? instructionHolder(list, instruction) : undefined;
    return {
      to: parentId ? assemblyGeneralHref(parentId) : '/assembly',
      label: card?.name.trim() || GENERAL_LABEL,
    };
  }
  return {
    to: assemblyModelHref(modelCode),
    label:
      machineTemplateName(machineTemplateOf(list, modelCode)?.name ?? '') ||
      modelName(models, modelCode),
  };
}

/** One machine's entry, by its model's code (codes compare without regard to case). */
export function instructionMachine(
  machines: readonly InstructionMachine[],
  modelCode: string,
): InstructionMachine | undefined {
  const code = modelCode.toLowerCase();
  return machines.find((machine) => machine.modelCode?.toLowerCase() === code);
}

/** One general card's entry, by the card's id. */
export function instructionCard(
  machines: readonly InstructionMachine[],
  cardId: string,
): InstructionMachine | undefined {
  return machines.find(
    (machine) => machine.modelCode === undefined && machine.templateId === cardId,
  );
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
