import { formatMinutes, type TemplateSummary } from '@modig/shared';
import { formatDate } from '../../lib/format';
import { usePersonName } from '../../lib/usePeople';
import { DocumentCard } from '../templates/DocumentCard';

/**
 * An assembly instruction as a card: its name, tasks, size and time, drawn as every document
 * under a machine template is. `href` is where it opens: where it is read, or its editor under
 * its machine template.
 */
export function InstructionCard({
  instruction,
  canWrite,
  href,
  headingLevel,
}: {
  instruction: TemplateSummary;
  /** Those who write it also see whether its draft has unpublished changes. */
  canWrite: boolean;
  href: string;
  /** 3 where the cards sit under a heading of their own (a model's, on the Assembly page). */
  headingLevel?: 2 | 3;
}) {
  const personName = usePersonName();
  const tasks = instruction.sectionTitles ?? [];
  return (
    <DocumentCard
      href={href}
      {...(headingLevel && { headingLevel })}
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
