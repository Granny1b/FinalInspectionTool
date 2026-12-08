import { ListChecks } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { Button } from '../../../components/Button';
import { Dialog } from '../../../components/Dialog';
import type { Choice } from '../PrintToolbar';
import { taskSelectionLabel, type AssemblyTaskChoice } from './model';

type Props = Choice<number[] | null> & {
  /** Every task of the instruction, in its order. */
  tasks: AssemblyTaskChoice[];
};

/**
 * Which tasks to print, in the print preview's toolbar: a button that says what is printed now
 * ("All 12 tasks", "Tasks 1, 3 of 12") and opens the list of tasks to tick. Null is the entire
 * instruction.
 */
export function TaskPicker({ tasks, value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs font-medium text-ink-500">Print</span>
      <Button
        variant="secondary"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        data-print-tasks=""
        className="h-8 px-3 pointer-coarse:h-10"
      >
        <ListChecks size={16} aria-hidden="true" />
        {taskSelectionLabel(value, tasks.length)}
      </Button>
      {open && (
        <TaskDialog
          tasks={tasks}
          value={value}
          onChange={onChange}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

function TaskDialog({ tasks, value, onChange, onClose }: Props & { onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [ticked, setTicked] = useState(() => new Set(value ?? tasks.map((task) => task.number)));
  const all = ticked.size === tasks.length;

  function toggle(number: number, on: boolean) {
    setTicked((current) => {
      const next = new Set(current);
      if (on) next.add(number);
      else next.delete(number);
      return next;
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (ticked.size === 0) return;
    onChange(all ? null : [...ticked].sort((a, b) => a - b));
    dialogRef.current?.close();
  }

  return (
    <Dialog
      dialogRef={dialogRef}
      title="Tasks to print"
      description="Tick the tasks you need on paper. Each keeps its number, so step 3.2 is step 3.2 in every printout."
      onClose={onClose}
    >
      <form onSubmit={submit} className="mt-4">
        <div className="flex items-center justify-between gap-4 text-sm">
          <p className="text-ink-500" aria-live="polite">
            {ticked.size} of {tasks.length} chosen
          </p>
          <div className="flex gap-4">
            <button
              type="button"
              className="font-medium text-brand-700 underline-offset-2 hover:underline disabled:text-ink-400 disabled:no-underline"
              disabled={all}
              onClick={() => setTicked(new Set(tasks.map((task) => task.number)))}
            >
              Select all
            </button>
            <button
              type="button"
              className="font-medium text-brand-700 underline-offset-2 hover:underline disabled:text-ink-400 disabled:no-underline"
              disabled={ticked.size === 0}
              onClick={() => setTicked(new Set())}
            >
              Clear
            </button>
          </div>
        </div>
        <ul className="mt-3 max-h-[50dvh] divide-y divide-ink-100 overflow-y-auto rounded-lg border border-ink-200">
          {tasks.map((task) => (
            <li key={task.number}>
              <label className="flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-ink-50 pointer-coarse:py-3">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 shrink-0 accent-brand-600"
                  checked={ticked.has(task.number)}
                  onChange={(event) => toggle(task.number, event.target.checked)}
                />
                <span className="min-w-0 flex-1 text-sm text-ink-900">
                  <span className="mr-2 font-semibold tabular-nums">{task.number}</span>
                  <span className="wrap-break-word">{task.title || 'Untitled task'}</span>
                </span>
                <span className="shrink-0 text-xs whitespace-nowrap text-ink-500">
                  {task.stats}
                </span>
              </label>
            </li>
          ))}
        </ul>
        {ticked.size === 0 && (
          <p role="alert" className="mt-3 text-sm font-medium text-nok-fg">
            Tick at least one task.
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => dialogRef.current?.close()}>
            Cancel
          </Button>
          <Button type="submit" disabled={ticked.size === 0}>
            {all ? 'Show the entire instruction' : 'Show these tasks'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
