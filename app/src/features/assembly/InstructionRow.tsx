import { formatMinutes, type TemplateSummary } from '@modig/shared';
import { formatDate } from '../../lib/format';
import { usePersonName } from '../../lib/usePeople';
import { DocumentRow } from '../templates/DocumentList';

/**
 * An assembly instruction as a row of its machine template's Assembly tab: its name, tasks, size
 * and time, drawn as every document under a machine template is. `href` is where it opens: where
 * it is read, or its editor under its machine template.
 */
export function InstructionRow({
  instruction,
  canWrite,
  href,
}: {
  instruction: TemplateSummary;
  /** Those who write it also see whether its draft has unpublished changes. */
  canWrite: boolean;
  href: string;
}) {
  const personName = usePersonName();
  const tasks = instruction.sectionTitles ?? [];
  return (
    <DocumentRow
      href={href}
      title={instruction.name || 'Untitled assembly instruction'}
      publishedRevision={instruction.publishedRevision}
      unpublishedChanges={canWrite && instruction.hasUnpublishedChanges}
      parts={{
        label: 'Tasks',
        titles: tasks,
        untitled: 'Untitled task',
        empty: 'No tasks yet.',
      }}
      stats={[
        { label: 'Tasks', value: String(tasks.length) },
        { label: 'Steps', value: String(instruction.itemCount) },
        { label: 'Time', value: formatMinutes(instruction.totalMinutes ?? 0) },
        {
          label: 'Last edited',
          value: formatDate(instruction.updatedAt),
          title: personName(instruction.updatedBy),
        },
      ]}
    />
  );
}
