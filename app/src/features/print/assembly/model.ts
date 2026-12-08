/**
 * An assembly instruction on paper: the whole of it, or only some of its tasks. A cover with what
 * it is (model, revision, when published, size and time, what was printed and when, its tasks as
 * contents), then each task with its steps as the app shows them: the step, its instructions,
 * who does it and in how long, bolts, part numbers, documents and pictures.
 *
 * A printout is a copy nobody updates: it says which revision it is and that it is uncontrolled
 * when printed, on the cover, over the first task and at the foot of every page, with the date it
 * was printed. Pure, so the rules are unit-tested; the components only lay it out.
 */
import {
  documentName,
  formatFastener,
  formatMinutes,
  stepRef,
  stepsMinutes,
  totalMinutes,
  type Section,
} from '@modig/shared';
import { formatDate } from '../../../lib/format';
import { stepCountText, taskCountText } from '../../assembly/wording';
import { APPENDIX_IMAGES_PER_ROW, chunk, type AppendixImage } from '../appendix';
import { clip, company, SEPARATOR, type FrontField, type PrintContext } from '../model';

/** Above the title on the cover, and in the file name. */
export const ASSEMBLY_PRINT_KIND = 'Assembly instruction';
/** On the cover, over the first task and at the foot of every page. */
export const UNCONTROLLED = 'Uncontrolled when printed';
/** The instruction's name as the footer has it: cut, so the footer stays on one line. */
const FOOTER_NAME_LENGTH = 48;

export type AssemblyPrintStep = {
  /** "3.12" */
  ref: string;
  /** What to do. */
  text: string;
  /** How to do it (the step's instructions); may be empty. */
  instructions: string;
  /** "10 min", or '' when the step has no time. */
  time: string;
  /** Who does it, "Mechanics"; may be empty. */
  department: string;
  /** The parts come ready from pre-assembly. */
  fromPreAssembly: boolean;
  /** "8 pcs MC6S M8x25", a line each. */
  bolts: string[];
  partNumbers: string[];
  /** The assembly the parts are found in: "82265 Base, HHV3"; may be empty. */
  assy: string;
  /** Each document's name, and where it is (a web address or a path), when that says more. */
  documents: { name: string; target: string }[];
  /** Its pictures, APPENDIX_IMAGES_PER_ROW to a row, each with its verdict and caption. */
  pictures: AppendixImage[][];
};

export type AssemblyPrintTask = {
  /** Its number in the whole instruction: an extract keeps it, so "3.2" is the same step. */
  number: number;
  title: string;
  /** "5 steps · 40 min" */
  stats: string;
  steps: AssemblyPrintStep[];
};

export type AssemblyPrintModel = {
  /** Tells it from the other printouts' models. */
  document: 'assembly';
  /** One way to print it (the print machinery keys its readiness on a document's mode). */
  mode: 'assembly';
  companyName: string;
  /** The instruction's name. */
  title: string;
  /** A draft's marker: what it prints is not what anyone builds from yet. */
  draft: boolean;
  /** "Rev 2", or "Draft – Rev 3". */
  revisionLabel: string;
  /** Under the cover's "UNCONTROLLED WHEN PRINTED": what this copy is and what to do about it. */
  notice: string;
  /** The same in one line, over the first task: "Rev 2 · Uncontrolled when printed · Printed …". */
  control: string;
  /** Machine model, Revision, Published (or Status), Size, Printed. */
  fields: FrontField[];
  /** The tasks printed, in the instruction's order. */
  tasks: AssemblyPrintTask[];
  /** Null for the entire instruction; for an extract "Tasks 1, 3–5 of 12" or "Task 3 of 12". */
  extract: string | null;
  /** Whether the cover is printed (an extract of a task or two may go without). */
  cover: boolean;
  /** No deviations: nothing is checked on these pages. */
  deviations: { kind: 'none' };
  /** Right of the instruction's heading: "HHV-3 24-Tools scheme · Rev 2". */
  checklistTitle: string;
  /** Under "Print preview": the instruction's name. */
  subject: string;
  /** Bottom left of every page: the instruction, its revision, uncontrolled, the print date. */
  footer: string;
  /** The document title, which Chrome offers as the PDF's file name. */
  fileName: string;
};

/** A task to choose in the print preview: its number, title and size. */
export type AssemblyTaskChoice = Pick<AssemblyPrintTask, 'number' | 'title' | 'stats'>;

/** What it is printed from: a published revision of an assembly instruction, or its draft. */
export type AssemblyPrintSource = {
  name: string;
  sections: readonly Section[];
  revision: number;
  /** When and by whom it was published (a revision's `updatedAt` and `updatedBy`). */
  updatedAt: string;
  updatedBy: string;
};

export type AssemblyPrintOptions = PrintContext & {
  draft: boolean;
  /** The day it is printed, "2026-12-08". */
  printedOn: string;
  /** The tasks to print, by number; null or none of them for the entire instruction. */
  tasks?: readonly number[] | null;
  /** Without the cover page; the first task's page still says what the copy is. */
  cover?: boolean;
};

export function assemblyPrint(
  source: AssemblyPrintSource,
  { draft, printedOn, tasks: wanted = null, cover = true, ...context }: AssemblyPrintOptions,
): AssemblyPrintModel {
  const companyName = company(context);
  const title = source.name.trim() || ASSEMBLY_PRINT_KIND;
  const revisionLabel = draft ? `Draft – Rev ${source.revision}` : `Rev ${source.revision}`;
  const { personName = (email: string) => email } = context;
  const all = printTasks(source.sections);
  const selection = selectedTasks(wanted, all.length);
  const tasks = selection ? all.filter((task) => selection.includes(task.number)) : all;
  const extract = selection ? taskSelectionLabel(selection, all.length) : null;
  const steps = source.sections.reduce((sum, section) => sum + section.items.length, 0);
  const minutes = totalMinutes(source.sections);
  return {
    document: 'assembly',
    mode: 'assembly',
    companyName,
    title,
    draft,
    revisionLabel,
    notice: draft
      ? `This copy is a draft (Rev ${source.revision}, not published), printed ${printedOn}. Do not build from it.`
      : `This copy is Rev ${source.revision}, printed ${printedOn}. It is not updated when the instruction changes: check in the app that Rev ${source.revision} is still the latest before working from it.`,
    control: [revisionLabel, UNCONTROLLED, `Printed ${printedOn}`].join(SEPARATOR),
    fields: [
      { label: 'Machine model', value: context.modelLabel },
      { label: 'Revision', value: revisionLabel },
      draft
        ? { label: 'Status', value: 'Not published' }
        : {
            label: 'Published',
            value: `${formatDate(source.updatedAt)} by ${personName(source.updatedBy)}`,
          },
      {
        label: 'Size',
        value: [
          taskCountText(all.length),
          stepCountText(steps),
          minutes > 0 && formatMinutes(minutes),
        ]
          .filter(Boolean)
          .join(SEPARATOR),
      },
      {
        label: 'Printed',
        value: `${printedOn}${SEPARATOR}${extract ? `${extract} (an extract)` : 'The entire instruction'}`,
      },
    ],
    tasks,
    extract,
    cover,
    deviations: { kind: 'none' },
    checklistTitle: `${title}${SEPARATOR}${revisionLabel}`,
    subject: title,
    footer: [
      clip(title, FOOTER_NAME_LENGTH),
      revisionLabel,
      extract,
      UNCONTROLLED,
      `Printed ${printedOn}`,
    ]
      .filter(Boolean)
      .join(SEPARATOR),
    fileName: [title, revisionLabel, extract, ASSEMBLY_PRINT_KIND].filter(Boolean).join(' – '),
  };
}

/** Every task of an instruction, to choose which of them to print. */
export function assemblyTaskChoices(sections: readonly Section[]): AssemblyTaskChoice[] {
  return sections.map((section, index) => ({
    number: index + 1,
    title: section.title.trim(),
    stats: taskStats(section),
  }));
}

/** "5 steps · 40 min" */
function taskStats(section: Section): string {
  const minutes = stepsMinutes(section.items);
  return [stepCountText(section.items.length), minutes > 0 && formatMinutes(minutes)]
    .filter(Boolean)
    .join(SEPARATOR);
}

function printTasks(sections: readonly Section[]): AssemblyPrintTask[] {
  return sections.map((section, taskIndex) => {
    return {
      number: taskIndex + 1,
      title: section.title.trim(),
      stats: taskStats(section),
      steps: section.items.map((item, stepIndex) => {
        const ref = stepRef(taskIndex, stepIndex);
        const step = item.assembly;
        return {
          ref,
          text: item.text.trim(),
          instructions: item.guide?.description?.trim() ?? '',
          time: step?.minutes ? formatMinutes(step.minutes) : '',
          department: step?.department?.trim() ?? '',
          fromPreAssembly: step?.fromPreAssembly === true,
          bolts: (step?.fasteners ?? []).map(formatFastener),
          partNumbers: step?.partNumbers ?? [],
          assy: [step?.assyNumber?.trim(), step?.assyName?.trim()].filter(Boolean).join(' '),
          documents: (step?.documents ?? []).map((document) => {
            const name = documentName(document);
            // A document without a label is named after its address: said once.
            return { name, target: document.target === name ? '' : document.target };
          }),
          pictures: chunk(
            (item.guide?.images ?? []).map((image) => ({
              // The copy with the arrows and boxes drawn on it, when there is one.
              imageId: image.renderedImageId ?? image.imageId,
              verdict: image.verdict,
              ref,
              caption: image.caption?.trim() ?? '',
            })),
            APPENDIX_IMAGES_PER_ROW,
          ),
        };
      }),
    };
  });
}

/**
 * The tasks asked for that the instruction has, each once and in its order; null when that is
 * none of them or all of them (the entire instruction).
 */
export function selectedTasks(
  wanted: readonly number[] | null | undefined,
  count: number,
): number[] | null {
  if (!wanted) return null;
  const numbers = [...new Set(wanted)]
    .filter((number) => Number.isInteger(number) && number >= 1 && number <= count)
    .sort((a, b) => a - b);
  return numbers.length === 0 || numbers.length === count ? null : numbers;
}

/** "1, 3–5, 8": numbers in order, a run of three or more as a range. */
export function taskRanges(numbers: readonly number[]): string {
  const parts: string[] = [];
  for (let index = 0; index < numbers.length; index += 1) {
    const start = numbers[index]!;
    let end = start;
    while (numbers[index + 1] === end + 1) {
      end += 1;
      index += 1;
    }
    if (end - start >= 2) parts.push(`${start}–${end}`);
    else if (end > start) parts.push(String(start), String(end));
    else parts.push(String(start));
  }
  return parts.join(', ');
}

/** "All 12 tasks", or "Tasks 1, 3–5 of 12": what the print preview's task button says. */
export function taskSelectionLabel(selection: readonly number[] | null, count: number): string {
  if (!selection) return count === 1 ? 'The only task' : `All ${count} tasks`;
  return `${selection.length === 1 ? 'Task' : 'Tasks'} ${taskRanges(selection)} of ${count}`;
}

/** The `tasks` query parameter ("1,3"): the numbers in it; null when it is absent or empty. */
export function parseTasks(value: string | null): number[] | null {
  if (!value) return null;
  const numbers = value
    .split(',')
    .filter((part) => /^[1-9]\d{0,3}$/.test(part))
    .map(Number);
  return numbers.length > 0 ? numbers : null;
}

/** Every picture the printout shows, in order, each once. */
export function assemblyPrintImageIds(model: Pick<AssemblyPrintModel, 'tasks'>): string[] {
  const ids = model.tasks.flatMap((task) =>
    task.steps.flatMap((step) => step.pictures.flat().map((picture) => picture.imageId)),
  );
  return [...new Set(ids)];
}
