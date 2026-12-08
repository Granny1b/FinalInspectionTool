import { BackLink } from '../../components/BackLink';
import { TabCount, TabLink, TabLinks } from '../../components/TabLinks';
import { modelName, useSettings } from '../../lib/useSettings';
import { hasFinalInspection } from './finalInspection';
import { CoverThumbnail } from './MachineCards';
import {
  assemblyInstructionsOf,
  qualityChecksHref,
  qualityChecksOf,
  templateAssemblyHref,
  templateFinalHref,
  templateOverviewHref,
  useTemplates,
} from './queries';

type Props = {
  /** The machine template. */
  templateId: string;
  modelCode: string;
  coverImageId: string | undefined;
  /** The tab shown under the header. */
  tab: 'overview' | 'assembly' | 'quality' | 'final';
};

/**
 * A machine template's page: "← Templates", its cover, its model's name (the page's heading) and
 * its tabs: Overview (the model, name and picture everything under it shares), then what is kept
 * under it in the order of a build: Assembly (n), Quality checks (n) and Final inspection (0 or
 * 1). The tabs are links to their own addresses, so Back and a shared link land on the same tab.
 */
export function MachineHeader({ templateId, modelCode, coverImageId, tab }: Props) {
  const templates = useTemplates();
  const settings = useSettings();
  const checks = templates.data ? qualityChecksOf(templates.data, templateId).length : null;
  const instructions = templates.data
    ? assemblyInstructionsOf(templates.data, modelCode).length
    : null;
  // One at most, and none until its checklist is begun.
  const template = templates.data?.find((entry) => entry.id === templateId);
  const final = template ? (hasFinalInspection(template) ? 1 : 0) : null;
  const name = modelName(settings.data?.machineModels, modelCode);
  return (
    <div>
      <BackLink to="/templates" label="Templates" />
      <div className="mt-3 flex items-center gap-4">
        {coverImageId && <CoverThumbnail imageId={coverImageId} />}
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight wrap-break-word text-ink-900">
            {name}
          </h1>
          <p className="mt-0.5 text-sm text-ink-500">
            {name === modelCode ? '' : `${modelCode} · `}Machine template: assembly, quality checks
            and final inspection
          </p>
        </div>
      </div>
      <TabLinks label="Machine template" className="mt-5">
        <TabLink to={templateOverviewHref(templateId)} current={tab === 'overview'}>
          Overview
        </TabLink>
        <TabLink to={templateAssemblyHref(templateId)} current={tab === 'assembly'}>
          Assembly
          <TabCount count={instructions} />
        </TabLink>
        <TabLink to={qualityChecksHref(templateId)} current={tab === 'quality'}>
          Quality checks
          <TabCount count={checks} />
        </TabLink>
        <TabLink to={templateFinalHref(templateId)} current={tab === 'final'}>
          Final inspection
          <TabCount count={final} />
        </TabLink>
      </TabLinks>
    </div>
  );
}
