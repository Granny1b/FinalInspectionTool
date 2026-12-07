import clsx from 'clsx';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

/**
 * A narrow screen keeps what tells the machines apart (name, model) and what matters most about
 * each, and leaves the rest out (first the last edit, then the lesser columns), instead of
 * squeezing the names into a column a word wide or scrolling the table sideways; the machine's own
 * page and the cards still show all of it. On a phone the headers and models may wrap too, and
 * the cells are a little tighter.
 */
const HEAD = 'px-2.5 py-2.5 font-medium sm:px-4 sm:whitespace-nowrap';
export const CELL = 'px-2.5 py-3.5 sm:px-4';
/** A cell of a list that may be long (a machine's instructions): the rows closer together. */
export const CELL_DENSE = 'px-2.5 py-2.5 sm:px-4';
/** A column shown from a tablet's width, and one from a small laptop's. */
export const FROM_SM = 'hidden sm:table-cell';
export const FROM_MD = 'hidden md:table-cell';
const FROM = { sm: FROM_SM, md: FROM_MD } as const;
/**
 * A row that opens something: the link in its first cell (`ROW_LINK`) covers the whole row, and
 * the row's outline shows where keyboard focus is.
 */
export const ROW =
  'relative -outline-offset-2 outline-brand-600 transition-colors hover:bg-ink-50 has-[a:focus-visible]:outline-2';
export const ROW_LINK = 'font-medium text-ink-900 outline-none after:absolute after:inset-0';

type Column = {
  label: string;
  /** Left out below this width. */
  from?: keyof typeof FROM;
  /** Numbers: set to the right. */
  numeric?: boolean;
};

/**
 * The machines as a table, a row each: on the Templates page what each template holds, on the
 * Instructions page each machine's assembly instructions. Its rows are `MachineRow`s. A machine's
 * own instructions are listed in the same table, with rows of their own (`InstructionList`).
 */
export function MachineTable({ columns, children }: { columns: Column[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-ink-200 bg-surface">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-ink-200 bg-ink-50 text-xs text-ink-500">
          <tr>
            {columns.map(({ label, from, numeric }) => (
              <th
                key={label}
                scope="col"
                className={clsx(HEAD, from && FROM[from], numeric && 'text-right')}
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-100">{children}</tbody>
      </table>
    </div>
  );
}

type RowProps = {
  /** Where the whole row leads. */
  href: string;
  /** The first two cells: the machine's name (the row's link) and its model. */
  name: string;
  model: string;
  /** The cells after them, one per remaining column. */
  children: ReactNode;
};

/** A machine's row: its name, its model, then the page's own cells. The whole row opens it. */
export function MachineRow({ href, name, model, children }: RowProps) {
  return (
    <tr className={ROW}>
      <td className={CELL}>
        <Link to={href} className={ROW_LINK}>
          {name}
        </Link>
      </td>
      <td className={clsx(CELL, 'text-ink-700 sm:whitespace-nowrap')}>{model}</td>
      {children}
    </tr>
  );
}

/** How many of a kind a machine has (instructions, quality checks), and their names. */
export function CountCell({
  count,
  names,
  always = false,
}: {
  count: number;
  names: string;
  /** Shown on a phone too: the column the page is about. */
  always?: boolean;
}) {
  return (
    <td className={clsx(CELL, !always && FROM_SM, 'max-w-48')}>
      <div className="text-ink-700 tabular-nums">{count === 0 ? 'None' : count}</div>
      {names && (
        <div className="truncate text-xs text-ink-500" title={names}>
          {names}
        </div>
      )}
    </td>
  );
}

/** When it was last edited, and by whom (the name; the email in the tooltip). */
export function EditedCell({
  date,
  by,
  email,
  dense = false,
}: {
  date: string;
  by: string;
  email: string;
  /** In a list of `CELL_DENSE` rows. */
  dense?: boolean;
}) {
  return (
    <td className={clsx(dense ? CELL_DENSE : CELL, FROM_MD, 'max-w-56')}>
      <div className="whitespace-nowrap text-ink-700">{date}</div>
      <div className="truncate text-xs text-ink-500" title={email}>
        {by}
      </div>
    </td>
  );
}
