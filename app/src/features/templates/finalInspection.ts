import type { Template, TemplateSummary } from '@modig/shared';

/**
 * A published revision of a final inspection as it is used now: for its machine template's model
 * and with its picture as they are, which are the machine template's own and not what the
 * revision recorded when it was published (the API does the same when a machine is given its
 * copy). Its name and its checklist are the revision's.
 */
export function underItsTemplate(
  revision: Template,
  machineTemplate: Pick<TemplateSummary, 'modelCode' | 'coverImageId'>,
): Template {
  const { coverImageId: _recorded, ...rest } = revision;
  return {
    ...rest,
    modelCode: machineTemplate.modelCode,
    ...(machineTemplate.coverImageId && { coverImageId: machineTemplate.coverImageId }),
  };
}
