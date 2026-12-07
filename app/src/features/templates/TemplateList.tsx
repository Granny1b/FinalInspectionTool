import type { MachineModel, TemplateSummary } from '@modig/shared';
import { formatDate } from '../../lib/format';
import { usePersonName } from '../../lib/usePeople';
import { modelName } from '../../lib/useSettings';
import { Badge, PublishedBadge } from './Badge';
import { hasFinalInspection } from './finalInspection';
import { CELL, CountCell, EditedCell, MachineRow, MachineTable } from './MachineTable';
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
 * One row per machine template, with what is kept under it in the order of a build: its assembly
 * instructions, its quality checks and its final inspection. The whole row opens it. A narrow
 * screen keeps the name, the model and the final inspection (MachineTable).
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
    <MachineTable
      columns={[
        { label: 'Template' },
        { label: 'Machine model' },
        { label: 'Assembly', from: 'sm' },
        { label: 'Quality checks', from: 'sm' },
        { label: 'Final inspection' },
        { label: 'Last edited', from: 'md' },
      ]}
    >
      {templates.map((template) => (
        <MachineRow
          key={template.id}
          href={templateOverviewHref(template.id)}
          name={template.name || 'Untitled template'}
          model={modelName(models, template.modelCode)}
        >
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
          <EditedCell
            date={formatDate(template.updatedAt)}
            by={personName(template.updatedBy)}
            email={template.updatedBy}
          />
        </MachineRow>
      ))}
    </MachineTable>
  );
}
