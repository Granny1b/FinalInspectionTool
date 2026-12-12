import { GENERAL_LABEL } from '@modig/shared';
import { BackLink } from '../../components/BackLink';
import { TabCount, TabLink, TabLinks } from '../../components/TabLinks';
import { modelName, useSettings } from '../../lib/useSettings';
import { CoverThumbnail } from './MachineCards';
import {
  assemblyInstructionsOf,
  finalInspectionsHref,
  finalInspectionsOf,
  qualityChecksHref,
  qualityChecksOf,
  templateAssemblyHref,
  templateOverviewHref,
  useTemplates,
} from './queries';

type Props = {
  /** The machine template. */
  templateId: string;
  /** None for a general card. */
  modelCode: string | undefined;
  /** Its own name: a general card's heading (a machine template's is its model's). */
  name: string;
  coverImageId: string | undefined;
  /** The tab shown under the header. */
  tab: 'overview' | 'assembly' | 'quality' | 'final';
};

/**
 * A machine template's page: "← Templates", its cover, its model's name (the page's heading) and
 * its tabs: Overview (the model, name and picture everything under it shares), then what is kept
 * under it in the order of a build: Assembly (n), Quality checks (n) and Final inspections (n).
 * The tabs are links to their own addresses, so Back and a shared link land on the same tab.
 *
 * A general card ("CMM") is headed by its own name, and has no Final inspections tab.
 */
export function MachineHeader({ templateId, modelCode, name: ownName, coverImageId, tab }: Props) {
  const templates = useTemplates();
  const settings = useSettings();
  const general = modelCode === undefined;
  const checks = templates.data ? qualityChecksOf(templates.data, templateId).length : null;
  const instructions = templates.data
    ? assemblyInstructionsOf(templates.data, { id: templateId, modelCode }).length
    : null;
  const finals = templates.data ? finalInspectionsOf(templates.data, templateId).length : null;
  const name = general
    ? ownName.trim() || 'Untitled'
    : modelName(settings.data?.machineModels, modelCode);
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
            {general
              ? `${GENERAL_LABEL} · assembly and quality checks`
              : `${name === modelCode ? '' : `${modelCode} · `}Machine template: assembly, quality checks and final inspections`}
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
        {!general && (
          <TabLink to={finalInspectionsHref(templateId)} current={tab === 'final'}>
            Final inspections
            <TabCount count={finals} />
          </TabLink>
        )}
      </TabLinks>
    </div>
  );
}
