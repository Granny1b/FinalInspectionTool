import type { MachineModel, TemplateSummary } from '@modig/shared';
import { formatDate } from '../../lib/format';
import { usePersonName } from '../../lib/usePeople';
import { modelName } from '../../lib/useSettings';
import { Badge, FinalInspectionBadge, InstructionsBadge, QualityChecksBadge } from './Badge';
import { hasFinalInspection } from './finalInspection';
import { MachineCard, MachineCards } from './MachineCards';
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
 * The templates as cards with their cover photos (MachineCard): the name and model, what is kept
 * under it as badges, their names and the last edit. The whole card opens the template.
 */
export function TemplateCards({
  templates,
  qualityChecks,
  instructions,
  models,
  showDrafts,
}: Props) {
  // The name, as in the list; the email stays in the tooltip.
  const personName = usePersonName();
  return (
    <MachineCards>
      {templates.map((template) => {
        const checks = qualityChecks.get(template.id) ?? [];
        const written = instructions.get(template.id) ?? [];
        return (
          <MachineCard
            key={template.id}
            href={templateOverviewHref(template.id)}
            name={template.name || 'Untitled template'}
            model={modelName(models, template.modelCode)}
            coverImageId={template.coverImageId}
            // What is kept under it, in the order of a build. The final inspection's draft is only
            // mentioned when it differs from the published revision.
            badges={
              <>
                <InstructionsBadge count={written.length} />
                <QualityChecksBadge count={checks.length} />
                <FinalInspectionBadge
                  exists={hasFinalInspection(template)}
                  revision={template.publishedRevision}
                />
                {showDrafts &&
                  template.hasUnpublishedChanges &&
                  template.publishedRevision !== null && (
                    <Badge tone="brand">Unpublished changes</Badge>
                  )}
              </>
            }
            facts={[
              { label: 'Assembly', value: instructionNames(written) },
              { label: 'Quality checks', value: qualityCheckNames(checks) },
              {
                label: 'Last edited',
                value: `${formatDate(template.updatedAt)} · ${personName(template.updatedBy)}`,
                title: template.updatedBy,
              },
            ]}
          />
        );
      })}
    </MachineCards>
  );
}
