/**
 * Searching one machine's assembly instructions, where there may be thirty of them: by what an
 * instruction is called and by the tasks it holds, which is what its summary in the list carries.
 * (The steps themselves are searched inside an instruction, and from the sidebar's Search.)
 */
import type { TemplateSummary } from '@modig/shared';
import { instructionName } from './machines';

/** A task of an instruction that a search found: its number in the instruction and its title. */
export type FoundTask = { number: number; title: string };

/** An instruction as the list shows it under a search. */
export type FoundInstruction = {
  instruction: TemplateSummary;
  /** The tasks with one of the words in their title, in the instruction's order: why it matched. */
  tasks: FoundTask[];
};

const fold = (text: string) => text.toLocaleLowerCase('sv');

/** The words of a search: lower-case, split at spaces. None for an empty one. */
export function searchWords(query: string): string[] {
  return fold(query).split(/\s+/).filter(Boolean);
}

/**
 * The instructions with every word of `query` in their name or in the title of one of their tasks
 * (a word may be in the name and another in a task). Case doesn't matter, nor does the case of
 * Swedish letters. Those whose name alone has every word come first, then those found by a task;
 * within each the order is kept as given (by name). An empty query finds them all, without tasks.
 */
export function findInstructions(
  instructions: readonly TemplateSummary[],
  query: string,
): FoundInstruction[] {
  const words = searchWords(query);
  if (words.length === 0) return instructions.map((instruction) => ({ instruction, tasks: [] }));
  const byName: FoundInstruction[] = [];
  const byTask: FoundInstruction[] = [];
  for (const instruction of instructions) {
    const name = fold(instructionName(instruction));
    const titles = (instruction.sectionTitles ?? []).map(fold);
    const everywhere = [name, ...titles].join('\n');
    if (!words.every((word) => everywhere.includes(word))) continue;
    const tasks = titles.flatMap((title, index): FoundTask[] =>
      words.some((word) => title.includes(word))
        ? [{ number: index + 1, title: instruction.sectionTitles?.[index] ?? '' }]
        : [],
    );
    const found = { instruction, tasks };
    if (words.every((word) => name.includes(word))) byName.push(found);
    else byTask.push(found);
  }
  return [...byName, ...byTask];
}

/** "3 of 30 instructions match", "1 of 30 instructions matches", "No instructions match". */
export function matchCountText(found: number, of: number): string {
  if (found === 0) return 'No instructions match';
  return `${found} of ${of} instruction${of === 1 ? '' : 's'} match${found === 1 ? 'es' : ''}`;
}
