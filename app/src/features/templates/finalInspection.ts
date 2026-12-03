import type { Template, TemplateSummary } from '@modig/shared';

/**
 * Whether a machine template has a final inspection yet: something published, or a checklist an
 * admin has begun. A new template has neither, and needs neither: it is the container of its
 * model's assembly instructions, quality checks and final inspection, each added when it is
 * written.
 */
export function hasFinalInspection(
  template: Pick<TemplateSummary, 'publishedRevision' | 'itemCount' | 'sectionTitles'>,
): boolean {
  return (
    template.publishedRevision !== null ||
    template.itemCount > 0 ||
    (template.sectionTitles?.length ?? 0) > 0
  );
}

/**
 * A published revision of a final inspection as it is used now: under its machine template's
 * name, model and picture as they are, which are the template's own and not what the revision
 * recorded when it was published (the API does the same when a machine is given its copy).
 */
export function underItsTemplate(
  revision: Template,
  template: Pick<TemplateSummary, 'name' | 'modelCode' | 'coverImageId'>,
): Template {
  const { coverImageId: _recorded, ...rest } = revision;
  return {
    ...rest,
    name: template.name,
    modelCode: template.modelCode,
    ...(template.coverImageId && { coverImageId: template.coverImageId }),
  };
}
