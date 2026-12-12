import type { MachineModel, TemplateSummary } from '@modig/shared';
import { formatDate } from '../../lib/format';
import { usePersonName } from '../../lib/usePeople';
import { modelName } from '../../lib/useSettings';
import { CountCell, EditedCell, MachineRow, MachineTable } from './MachineTable';
import {
  finalInspectionNames,
  instructionNames,
  lastEdited,
  qualityCheckNames,
} from './qualityCheckList';
import { templateOverviewHref } from './queries';

type Props = {
  /** The machine templates, one per machine model. */
  templates: TemplateSummary[];
  /** Each template's final inspections, by its id. */
  finalInspections: ReadonlyMap<string, TemplateSummary[]>;
  /** Each template's quality checks, by its id. */
  qualityChecks: ReadonlyMap<string, TemplateSummary[]>;
  /** Each template's assembly instructions, by its id. */
  instructions: ReadonlyMap<string, TemplateSummary[]>;
  models: MachineModel[] | undefined;
  /** General cards: no model column, and no final inspections. */
  general?: boolean;
};

/**
 * One row per machine template, with what is kept under it in the order of a build: its assembly
 * instructions, its quality checks and its final inspections, each as how many and their names
 * ("(draft)" for one never published). The whole row opens it. A narrow screen keeps the name,
 * the model and the final inspections (MachineTable).
 */
export function TemplateList({
  templates,
  finalInspections,
  qualityChecks,
  instructions,
  models,
  general = false,
}: Props) {
  const personName = usePersonName();
  return (
    <MachineTable
      columns={[
        { label: 'Template' },
        { label: 'Machine model' },
        { label: 'Assembly', from: general ? undefined : 'sm' },
        { label: 'Quality checks', from: general ? undefined : 'sm' },
        ...(general ? [] : [{ label: 'Final inspections' }]),
        { label: 'Last edited', from: 'md' },
      ]}
    >
      {templates.map((template) => {
        const finals = finalInspections.get(template.id) ?? [];
        const checks = qualityChecks.get(template.id) ?? [];
        const written = instructions.get(template.id) ?? [];
        const edited = lastEdited(template, [...finals, ...checks]);
        return (
          <MachineRow
            key={template.id}
            href={templateOverviewHref(template.id)}
            name={template.name || 'Untitled template'}
            model={modelName(models, template.modelCode)}
          >
            <CountCell count={written.length} names={instructionNames(written)} always={general} />
            <CountCell count={checks.length} names={qualityCheckNames(checks)} always={general} />
            {!general && (
              <CountCell count={finals.length} names={finalInspectionNames(finals)} always />
            )}
            <EditedCell
              date={formatDate(edited.updatedAt)}
              by={personName(edited.updatedBy)}
              email={edited.updatedBy}
            />
          </MachineRow>
        );
      })}
    </MachineTable>
  );
}
