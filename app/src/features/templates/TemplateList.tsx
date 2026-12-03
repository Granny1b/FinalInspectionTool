import type { MachineModel, TemplateSummary } from '@modig/shared';
import clsx from 'clsx';
import { Link } from 'react-router';
import { formatDate } from '../../lib/format';
import { usePersonName } from '../../lib/usePeople';
import { modelName } from '../../lib/useSettings';
import { Badge, PublishedBadge } from './Badge';
import { hasFinalInspection } from './finalInspection';
import { instructionNames, qualityCheckNames } from './qualityCheckList';
import { templateOverviewHref } from './queries';

type Props = {
  /** The machine templates, one per machine model. */
  templates: TemplateSummary[];
  /** Each template's quality checks, by its id. */
  qualityChecks: ReadonlyMap<string, TemplateSummary[]>;
  /** Each template's assembly instructions, by its id. */
  instructions: ReadonlyMap<string, TemplateSummary[]>;
  models: MachineModel[] | undefined;
  /** Admins also see which drafts have unpublished changes. */
  showDrafts: boolean;
};

/**
 * A narrow screen keeps what tells the templates apart (name, model) and its final inspection,
 * and leaves out the last edit, then also what else is kept under it, instead of squeezing the
 * names into a column a word wide or scrolling the table sideways; the template's own page and
 * the cards still show all of it. On a phone the headers and models may wrap too, and the cells
 * are a little tighter.
 */
const HEAD = 'px-2.5 py-2.5 font-medium sm:px-4 sm:whitespace-nowrap';
const CELL = 'px-2.5 py-3.5 sm:px-4';
const FROM_SM = 'hidden sm:table-cell';
const FROM_MD = 'hidden md:table-cell';

/**
 * One row per machine template, with what is kept under it in the order of a build: its assembly
 * instructions, its quality checks and its final inspection. The whole row opens it.
 */
export function TemplateList({
  templates,
  qualityChecks,
  instructions,
  models,
  showDrafts,
}: Props) {
  const personName = usePersonName();
  return (
    <div className="overflow-x-auto rounded-lg border border-ink-200 bg-surface">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-ink-200 bg-ink-50 text-xs text-ink-500">
          <tr>
            <th scope="col" className={HEAD}>
              Template
            </th>
            <th scope="col" className={HEAD}>
              Machine model
            </th>
            <th scope="col" className={clsx(HEAD, FROM_SM)}>
              Assembly
            </th>
            <th scope="col" className={clsx(HEAD, FROM_SM)}>
              Quality checks
            </th>
            <th scope="col" className={HEAD}>
              Final inspection
            </th>
            <th scope="col" className={clsx(HEAD, FROM_MD)}>
              Last edited
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-100">
          {templates.map((template) => (
            <tr
              key={template.id}
              // The name's link covers the row; the outline shows where keyboard focus is.
              className="relative -outline-offset-2 outline-brand-600 transition-colors hover:bg-ink-50 has-[a:focus-visible]:outline-2"
            >
              <td className={CELL}>
                <Link
                  to={templateOverviewHref(template.id)}
                  className="font-medium text-ink-900 outline-none after:absolute after:inset-0"
                >
                  {template.name || 'Untitled template'}
                </Link>
              </td>
              <td className={clsx(CELL, 'text-ink-700 sm:whitespace-nowrap')}>
                {modelName(models, template.modelCode)}
              </td>
              <CountCell
                count={(instructions.get(template.id) ?? []).length}
                names={instructionNames(instructions.get(template.id) ?? [])}
              />
              <CountCell
                count={(qualityChecks.get(template.id) ?? []).length}
                names={qualityCheckNames(qualityChecks.get(template.id) ?? [])}
              />
              <td className={CELL}>
                {hasFinalInspection(template) ? (
                  <>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <PublishedBadge revision={template.publishedRevision} />
                      {showDrafts &&
                        template.hasUnpublishedChanges &&
                        template.publishedRevision !== null && (
                          <Badge tone="brand">Unpublished changes</Badge>
                        )}
                    </div>
                    <div className="mt-1 text-xs text-ink-500 tabular-nums">
                      {template.itemCount} {template.itemCount === 1 ? 'row' : 'rows'}
                    </div>
                  </>
                ) : (
                  <span className="text-ink-700">None</span>
                )}
              </td>
              <td className={clsx(CELL, FROM_MD, 'max-w-56')}>
                <div className="whitespace-nowrap text-ink-700">
                  {formatDate(template.updatedAt)}
                </div>
                <div className="truncate text-xs text-ink-500" title={template.updatedBy}>
                  {personName(template.updatedBy)}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** How many of a kind a machine template has (instructions, quality checks), and their names. */
function CountCell({ count, names }: { count: number; names: string }) {
  return (
    <td className={clsx(CELL, FROM_SM, 'max-w-48')}>
      <div className="text-ink-700 tabular-nums">{count === 0 ? 'None' : count}</div>
      {names && (
        <div className="truncate text-xs text-ink-500" title={names}>
          {names}
        </div>
      )}
    </td>
  );
}
