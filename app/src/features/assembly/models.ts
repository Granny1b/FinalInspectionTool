/**
 * The machine template an assembly instruction is written under (by its id), whose model is the
 * instruction's; or the general card it is written for, which has none (`modelName` is then the
 * card's name).
 */
export type AssemblyMachine = {
  templateId: string;
  modelCode: string | undefined;
  modelName: string;
};

/** Where a new instruction under `machine` goes: its model, or its general card. */
export function instructionOwner(
  machine: AssemblyMachine,
): { modelCode: string } | { parentId: string } {
  return machine.modelCode === undefined
    ? { parentId: machine.templateId }
    : { modelCode: machine.modelCode };
}
