/**
 * What the machine pages show, worked out without a browser: the list's filters (kept in the
 * address), each check's words, and the templates a machine of a model can get copies of.
 */
import {
  checklistChangesText,
  finalInspectionTitle,
  compareQualityChecks,
  isGeneral,
  machineStage,
  MACHINE_STAGES,
  qualityCheckShortName,
  type ChecklistKind,
  type InspectionKind,
  type MachineCheck,
  type MachineModel,
  type MachineStage,
  type MachineSummary,
  type TemplateSummary,
} from '@modig/shared';
import { modelName } from '../../lib/useSettings';

/** A machine's page. */
export function machineHref(id: string): string {
  return `/machines/${id}`;
}

// ---------------------------------------------------------------------------------------------
// The list's filters (?q=&model=&stage=)
// ---------------------------------------------------------------------------------------------

export type MachineFilter = { query: string; model: string; stage: MachineStage | '' };

export function filterFromParams(params: URLSearchParams): MachineFilter {
  const stage = params.get('stage') ?? '';
  return {
    query: params.get('q') ?? '',
    model: params.get('model') ?? '',
    stage: (MACHINE_STAGES as readonly string[]).includes(stage) ? (stage as MachineStage) : '',
  };
}

/** Only the filters in use, so every machine has a clean address. */
export function filterToParams({ query, model, stage }: MachineFilter): URLSearchParams {
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  if (model) params.set('model', model);
  if (stage) params.set('stage', stage);
  return params;
}

export function isFiltered({ query, model, stage }: MachineFilter): boolean {
  return Boolean(query.trim() || model || stage);
}

const lower = (text: string) => text.toLocaleLowerCase('sv');

/**
 * The machines that match, in the order given (by Machine ID). Every word of the search must be in
 * the Machine ID, the serial number or the model's name: "magellan 016".
 */
export function filterMachines(
  machines: readonly MachineSummary[],
  { query, model, stage }: MachineFilter,
  models: readonly MachineModel[] | undefined,
): MachineSummary[] {
  return matchingMachines(machines, query, models).filter(
    (machine) =>
      (!model || machine.modelCode === model) &&
      (!stage || machineStage(machine.progress) === stage),
  );
}

/** What a machine is found by, and how a pick list names it. */
export type MachineChoice = Pick<
  MachineSummary,
  'id' | 'machineName' | 'serialNumber' | 'modelCode'
>;

/**
 * The machines whose Machine ID, serial number and model name hold every word of `query`, in the
 * order given: "magellan 016", "rigimill 2". All of them for an empty query.
 */
export function matchingMachines<T extends MachineChoice>(
  machines: readonly T[],
  query: string,
  models: readonly MachineModel[] | undefined,
): T[] {
  const words = lower(query).split(/\s+/).filter(Boolean);
  return machines.filter((machine) => {
    const haystack = lower(
      `${machine.machineName} ${machine.serialNumber} ${modelName(models, machine.modelCode)}`,
    );
    return words.every((word) => haystack.includes(word));
  });
}

// ---------------------------------------------------------------------------------------------
// A machine's checks
// ---------------------------------------------------------------------------------------------

/**
 * "Pre start up" for a quality check, "Final inspection – RigiMill MG" for a final inspection
 * (a model can have several: its name tells them apart), "Spot check" for one of those.
 */
export function checkTitle(check: Pick<MachineCheck, 'kind' | 'templateName'>): string {
  switch (check.kind) {
    case 'quality':
      return qualityCheckShortName(check.templateName) || 'Quality check';
    case 'spot':
      return 'Spot check';
    case 'final':
      return finalInspectionTitle(check.templateName);
  }
}

/** "Not started", "In progress · 12 / 20 rows", "Finalised". */
export function checkStateText(check: Pick<MachineCheck, 'state' | 'filled' | 'total'>): string {
  if (check.state === 'not_started') return 'Not started';
  if (check.state === 'finalised') return 'Finalised';
  return `In progress · ${check.filled} / ${check.total} rows`;
}

/**
 * "Based on Pre start up rev 3 · 2 rows added, 1 removed": where the machine's copy came from and
 * what the machine changed in it since.
 */
export function basedOnText(
  check: Pick<MachineCheck, 'kind' | 'templateName' | 'templateRevision' | 'changes'>,
): string {
  const source = `Based on ${checkTitle(check)} rev ${check.templateRevision}`;
  const changes = check.changes ? checklistChangesText(check.changes) : '';
  return changes ? `${source} · ${changes}` : source;
}

/**
 * The template has a newer revision than the one the copy is based on, and the check can still
 * be updated (a finalised one is reopened first).
 */
export function updateAvailable(
  check: Pick<MachineCheck, 'latestRevision' | 'templateRevision' | 'state'>,
): boolean {
  return (
    check.latestRevision !== null &&
    check.latestRevision > check.templateRevision &&
    check.state !== 'finalised'
  );
}

/** "Rev 4 available · this machine has rev 3". */
export function updateText(check: Pick<MachineCheck, 'latestRevision' | 'templateRevision'>) {
  return `Rev ${check.latestRevision} available · this machine has rev ${check.templateRevision}`;
}

/**
 * The check to do next on a machine, whose Start stands out: its first quality check not started
 * (in their order), else its first final inspection not started once no quality check is in
 * progress; null when there is none to start.
 */
export function nextCheck(
  checks: readonly Pick<MachineCheck, 'id' | 'kind' | 'state'>[],
): string | null {
  const quality = checks.find((check) => check.kind === 'quality' && check.state === 'not_started');
  if (quality) return quality.id;
  const busy = checks.some((check) => check.kind === 'quality' && check.state === 'in_progress');
  const final = checks.find((check) => check.kind === 'final' && check.state === 'not_started');
  return final && !busy ? final.id : null;
}

/** A check's page: a final inspection's, a quality check's or a spot check's. */
export const CHECK_PATHS: Record<InspectionKind, string> = {
  final: '/inspections',
  quality: '/quality-checks',
  spot: '/spot-checks',
};

/** Where an admin edits a machine's check's own checklist. */
export function checklistHref(kind: ChecklistKind, id: string): string {
  return `${CHECK_PATHS[kind]}/${id}/checklist`;
}

// ---------------------------------------------------------------------------------------------
// The templates a machine of a model gets copies of
// ---------------------------------------------------------------------------------------------

/** A published document a machine can have a copy of: a quality check or a final inspection. */
export type CheckChoice = {
  templateId: string;
  kind: InspectionKind;
  /** "Pre start up", "Final inspection – RigiMill MG". */
  title: string;
  /** The revision a copy is made of now. */
  revision: number;
  /** A general card's: the card's name ("CMM"). */
  card?: string;
};

/**
 * What a machine of `modelCode` can have copies of: the published quality checks of the model's
 * machine template in their order, then its published final inspections by name. A check copies
 * the latest published revision.
 */
export function checkChoices(
  templates: readonly TemplateSummary[],
  modelCode: string,
): CheckChoice[] {
  const machine = templates.find(
    (template) => template.kind === 'machine' && template.modelCode === modelCode,
  );
  if (!machine) return [];
  const published = (kind: 'quality' | 'final') =>
    templates.filter(
      (template) =>
        template.kind === kind &&
        template.parentId === machine.id &&
        template.publishedRevision !== null,
    );
  const quality = published('quality')
    .sort(compareQualityChecks)
    .map((template): CheckChoice => ({
      templateId: template.id,
      kind: 'quality',
      title: qualityCheckShortName(template.publishedName ?? template.name),
      revision: template.publishedRevision!,
    }));
  const final = published('final')
    .map((template): CheckChoice => ({
      templateId: template.id,
      kind: 'final',
      title: finalInspectionTitle(template.publishedName ?? template.name),
      revision: template.publishedRevision!,
    }))
    .sort((a, b) => BY_NAME.compare(a.title, b.title));
  return [...quality, ...final];
}

/** A published assembly instruction a machine can be bound to. */
export type AssemblyChoice = {
  templateId: string;
  title: string;
  revision: number;
  /** A general card's: the card's name ("CMM"). */
  card?: string;
};

/** The published assembly instructions of `modelCode`, by name. */
export function assemblyChoices(
  templates: readonly TemplateSummary[],
  modelCode: string,
): AssemblyChoice[] {
  return templates
    .filter(
      (template) =>
        template.kind === 'assembly' &&
        template.publishedRevision !== null &&
        (template.publishedModelCode ?? template.modelCode) === modelCode,
    )
    .map((template) => ({
      templateId: template.id,
      title: template.publishedName ?? template.name,
      revision: template.publishedRevision!,
    }))
    .sort((a, b) => BY_NAME.compare(a.title, b.title));
}

/**
 * What a general card ("CMM", "Pre-assembly") has for machines: its published assembly
 * instructions by name and its published quality checks in their order. Any machine, of any
 * model, may be given them; none is given them unless someone picks them.
 */
export type GeneralChoices = {
  cardId: string;
  name: string;
  instructions: AssemblyChoice[];
  checks: CheckChoice[];
};

/** The general cards with something published for machines, by name. */
export function generalChoices(templates: readonly TemplateSummary[]): GeneralChoices[] {
  return templates
    .filter((template) => template.kind === 'machine' && isGeneral(template))
    .map((card): GeneralChoices => {
      const name = card.name.trim() || 'Untitled';
      const published = (kind: 'quality' | 'assembly') =>
        templates.filter(
          (template) =>
            template.kind === kind &&
            template.parentId === card.id &&
            template.publishedRevision !== null,
        );
      return {
        cardId: card.id,
        name,
        instructions: published('assembly')
          .map((template) => ({
            templateId: template.id,
            title: template.publishedName ?? template.name,
            revision: template.publishedRevision!,
            card: name,
          }))
          .sort((a, b) => BY_NAME.compare(a.title, b.title)),
        checks: published('quality')
          .sort(compareQualityChecks)
          .map((template) => ({
            templateId: template.id,
            kind: 'quality',
            title: qualityCheckShortName(template.publishedName ?? template.name),
            revision: template.publishedRevision!,
            card: name,
          })),
      };
    })
    .filter((card) => card.instructions.length > 0 || card.checks.length > 0)
    .sort((a, b) => BY_NAME.compare(a.name, b.name) || a.cardId.localeCompare(b.cardId));
}

/**
 * The machine models a machine can be made of, by name: those with something published for a
 * machine to get (an assembly instruction, a quality check or a final inspection).
 */
export function machineModels(
  templates: readonly TemplateSummary[],
  models: readonly MachineModel[] | undefined,
): MachineModel[] {
  const codes = new Set(
    templates
      .filter((template) => template.kind === 'machine' || template.kind === 'assembly')
      .flatMap((template) => {
        // A general card, and its instructions, are no model's.
        const code =
          template.kind === 'assembly'
            ? (template.publishedModelCode ?? template.modelCode)
            : template.modelCode;
        return code ? [code] : [];
      }),
  );
  return [...codes]
    .filter(
      (code) =>
        checkChoices(templates, code).length > 0 || assemblyChoices(templates, code).length > 0,
    )
    .map((code) => ({ code, name: modelName(models, code) }))
    .sort((a, b) => BY_NAME.compare(a.name, b.name));
}

const BY_NAME = new Intl.Collator('sv', { sensitivity: 'base', numeric: true });

/** "the final inspection" for one, "2 final inspections" for more; false for none. */
function finalsText(checks: readonly Pick<CheckChoice, 'kind'>[]): string | false {
  const finals = checks.filter((choice) => choice.kind === 'final').length;
  return finals > 0 && (finals === 1 ? 'the final inspection' : `${finals} final inspections`);
}

/**
 * "1 assembly instruction, 3 quality checks and the final inspection": what a machine of a model
 * gets, as a sentence; "Nothing published yet" for none of it.
 */
export function contentsText(
  assemblies: number,
  checks: readonly Pick<CheckChoice, 'kind'>[],
): string {
  const quality = checks.filter((choice) => choice.kind === 'quality').length;
  const parts = [
    assemblies > 0 && `${assemblies} assembly instruction${assemblies === 1 ? '' : 's'}`,
    quality > 0 && `${quality} quality check${quality === 1 ? '' : 's'}`,
    finalsText(checks),
  ].filter((part) => part !== false);
  if (parts.length === 0) return 'Nothing published yet';
  const text =
    parts.length === 1 ? parts[0]! : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "3 quality checks and the final inspection", for a machine's checks as a sentence. */
export function choicesText(choices: readonly Pick<CheckChoice, 'kind'>[]): string {
  const quality = choices.filter((choice) => choice.kind === 'quality').length;
  const final = finalsText(choices);
  const qualityText = quality === 1 ? '1 quality check' : `${quality} quality checks`;
  if (quality === 0) return final ? final.charAt(0).toUpperCase() + final.slice(1) : 'No checks';
  return final ? `${qualityText} and ${final}` : qualityText;
}

/**
 * What deleting a machine takes with it, for the question before it: its checks (none started,
 * or it could not be deleted), and its assembly instructions with whatever is signed on them,
 * which is work that is gone for good and so is said in numbers.
 */
export function deleteMachineMessage(assemblies: number, signedSteps: number): string {
  if (assemblies === 0) {
    return 'The machine and its checks, none of them started, are deleted for good.';
  }
  const instructions = assemblies === 1 ? 'its assembly instruction' : 'its assembly instructions';
  const start = `The machine, its checks (none of them started) and ${instructions} are deleted for good`;
  if (signedSteps === 0) return `${start}.`;
  const steps = signedSteps === 1 ? 'the 1 step' : `the ${signedSteps} steps`;
  return `${start}, with ${steps} signed on ${assemblies === 1 ? 'it' : 'them'}.`;
}
