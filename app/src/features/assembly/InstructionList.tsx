import { formatMinutes } from '@modig/shared';
import clsx from 'clsx';
import { Link } from 'react-router';
import { formatDate } from '../../lib/format';
import { usePersonName } from '../../lib/usePeople';
import { markWords } from '../search/hits';
import { PublishedBadge } from '../templates/Badge';
import {
  CELL_DENSE as CELL,
  EditedCell,
  FROM_SM,
  MachineTable,
  ROW,
  ROW_LINK,
} from '../templates/MachineTable';
import { assemblyHref } from '../templates/queries';
import type { FoundInstruction, FoundTask } from './instructionSearch';
import { instructionName } from './machines';

/** How many found tasks a row names before "+3 more". */
const FOUND_TASKS_SHOWN = 6;

const NUMBER = `${CELL} text-right whitespace-nowrap text-ink-700 tabular-nums`;

type Props = {
  /** The instructions to list, in order: all of the machine's, or those a search found. */
  found: FoundInstruction[];
  /** The words searched for, marked where they are found; none without a search. */
  words: readonly string[];
};

/**
 * One machine's assembly instructions as a table, a row each, so thirty of them are still read
 * down one column of names: the name and its tasks on one line under it, its revision, how many
 * tasks and steps, the time and the last edit. Under a search the words are marked, and the line
 * of tasks names the ones that were found instead. The whole row opens the instruction to read.
 */
export function InstructionList({ found, words }: Props) {
  const personName = usePersonName();
  return (
    <MachineTable
      columns={[
        { label: 'Instruction' },
        { label: 'Revision', from: 'sm' },
        { label: 'Tasks', from: 'sm', numeric: true },
        { label: 'Steps', numeric: true },
        { label: 'Time', from: 'sm', numeric: true },
        { label: 'Last edited', from: 'md' },
      ]}
    >
      {found.map(({ instruction, tasks }) => {
        const titles = instruction.sectionTitles ?? [];
        return (
          <tr key={instruction.id} className={ROW}>
            {/* As wide as the table leaves, and no wider: a long line of tasks is cut, not the
                table scrolled sideways. */}
            <td className={clsx(CELL, 'w-full max-w-0')}>
              <Link to={assemblyHref(instruction.id)} className={clsx(ROW_LINK, 'wrap-break-word')}>
                <Marked text={instructionName(instruction)} words={words} />
              </Link>
              {tasks.length > 0 ? (
                <FoundTasks tasks={tasks} words={words} />
              ) : (
                titles.length > 0 && <AllTasks titles={titles} />
              )}
            </td>
            <td className={clsx(CELL, FROM_SM, 'whitespace-nowrap')}>
              <PublishedBadge revision={instruction.publishedRevision} />
            </td>
            <td className={clsx(NUMBER, FROM_SM)}>{titles.length}</td>
            <td className={NUMBER}>{instruction.itemCount}</td>
            <td className={clsx(NUMBER, FROM_SM)}>
              {formatMinutes(instruction.totalMinutes ?? 0)}
            </td>
            <EditedCell
              date={formatDate(instruction.updatedAt)}
              by={personName(instruction.updatedBy)}
              email={instruction.updatedBy}
              dense
            />
          </tr>
        );
      })}
    </MachineTable>
  );
}

const taskTitle = (title: string) => title.trim() || 'Untitled task';

/** Every task on one line, cut where the column ends: a search finds the ones cut off. */
function AllTasks({ titles }: { titles: readonly string[] }) {
  const numbered = titles.map((title, index) => `${index + 1} ${taskTitle(title)}`);
  return (
    <p className="mt-0.5 truncate text-xs text-ink-500">
      <span className="sr-only">Tasks: </span>
      {numbered.join(' · ')}
    </p>
  );
}

/** The tasks a search found, with their numbers and the words marked: why the row is listed. */
function FoundTasks({ tasks, words }: { tasks: readonly FoundTask[]; words: readonly string[] }) {
  const more = tasks.length - FOUND_TASKS_SHOWN;
  return (
    <ul aria-label="Tasks found" className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
      {tasks.slice(0, FOUND_TASKS_SHOWN).map((task) => (
        <li key={task.number} className="min-w-0 wrap-break-word text-ink-600">
          <span className="mr-1 text-ink-500 tabular-nums">{task.number}</span>
          <Marked text={taskTitle(task.title)} words={words} />
        </li>
      ))}
      {more > 0 && <li className="text-ink-500">+{more} more</li>}
    </ul>
  );
}

/** `text` with the searched words marked, as in the sidebar's Search. */
function Marked({ text, words }: { text: string; words: readonly string[] }) {
  if (words.length === 0) return text;
  return markWords(text, words).map((piece, index) =>
    piece.hit ? (
      <mark key={index} className="rounded-xs bg-transparent font-semibold text-brand-700">
        {piece.text}
      </mark>
    ) : (
      piece.text
    ),
  );
}
