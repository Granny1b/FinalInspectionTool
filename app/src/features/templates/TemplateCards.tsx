import type { MachineModel, TemplateSummary } from '@modig/shared';
import { formatDate } from '../../lib/format';
import { usePersonName } from '../../lib/usePeople';
import { modelName } from '../../lib/useSettings';
import { FinalInspectionsBadge, InstructionsBadge, QualityChecksBadge } from './Badge';
import { MachineCard, MachineCards } from './MachineCards';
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
  /** General cards: they have no final inspections. */
  general?: boolean;
};

/**
 * The templates as cards with their cover photos (MachineCard): the name and model, what is kept
 * under it as badges, their names and the last edit. The whole card opens the template.
 */
export function TemplateCards({
  templates,
  finalInspections,
  qualityChecks,
  instructions,
  models,
  general = false,
}: Props) {
  // The name, as in the list; the email stays in the tooltip.
  const personName = usePersonName();
  return (
    <MachineCards>
      {templates.map((template) => {
        const finals = finalInspections.get(template.id) ?? [];
        const checks = qualityChecks.get(template.id) ?? [];
        const written = instructions.get(template.id) ?? [];
        const edited = lastEdited(template, [...finals, ...checks]);
        return (
          <MachineCard
            key={template.id}
            href={templateOverviewHref(template.id)}
            name={template.name || 'Untitled template'}
            model={modelName(models, template.modelCode)}
            coverImageId={template.coverImageId}
            // What is kept under it, in the order of a build.
            badges={
              <>
                <InstructionsBadge count={written.length} />
                <QualityChecksBadge count={checks.length} />
                {!general && <FinalInspectionsBadge count={finals.length} />}
              </>
            }
            facts={[
              { label: 'Assembly', value: instructionNames(written) },
              { label: 'Quality checks', value: qualityCheckNames(checks) },
              ...(general
                ? []
                : [{ label: 'Final inspections', value: finalInspectionNames(finals) }]),
              {
                label: 'Last edited',
                value: `${formatDate(edited.updatedAt)} · ${personName(edited.updatedBy)}`,
                title: edited.updatedBy,
              },
            ]}
          />
        );
      })}
    </MachineCards>
  );
}
