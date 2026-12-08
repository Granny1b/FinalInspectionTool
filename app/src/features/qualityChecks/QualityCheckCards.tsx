import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { formatHours, sectionNumber, type TemplateSummary } from '@modig/shared';
import { GripVertical } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { formatDate } from '../../lib/format';
import { usePersonName } from '../../lib/usePeople';
import { DocumentCard, DocumentCards, NewDocumentCard } from '../templates/DocumentCard';
import { qualityCheckHref } from '../templates/queries';

type Props = {
  /** In the order they are done. */
  checks: TemplateSummary[];
  /** Those who write them also see which drafts have unpublished changes, and the New card. */
  canWrite: boolean;
  onNew: () => void;
  /**
   * Admins: the new order after a card was dragged (or moved with the keyboard) by its handle.
   * Without it the cards stay where they are.
   */
  onReorder?: (ids: string[]) => void;
};

/**
 * A machine's quality checks as cards, numbered in the order they are done on a machine: the
 * title ("Quality check – Pre start up"), who owns and wrote it, its revision, its sections, and
 * its rows, time and last edit. The whole card opens it. Those who write them get a dashed card
 * for another one at the end; admins drag a card by its handle to change the order.
 */
export function QualityCheckCards({ checks, canWrite, onNew, onReorder }: Props) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = checks.map((check) => check.id);
  const titleOf = (id: unknown) =>
    checks.find((check) => check.id === id)?.name || 'Untitled quality check';
  const placeOf = (id: unknown) => ids.indexOf(String(id)) + 1;
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${titleOf(active.id)}, number ${placeOf(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over ? `${titleOf(active.id)} is over number ${placeOf(over.id)}.` : undefined,
    onDragEnd: ({ active, over }) =>
      over ? `${titleOf(active.id)} is now number ${placeOf(over.id)}.` : undefined,
    onDragCancel: ({ active }) => `${titleOf(active.id)} stays where it was.`,
  };
  function onDragEnd({ active, over }: DragEndEvent) {
    if (!onReorder || !over || active.id === over.id) return;
    onReorder(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
  }

  const cards = (
    <DocumentCards>
      {checks.map((check, index) => (
        <QualityCheckCard
          key={check.id}
          check={check}
          number={index + 1}
          canWrite={canWrite}
          sortable={Boolean(onReorder)}
        />
      ))}
      {canWrite && (
        <NewDocumentCard
          label="New quality check"
          hint="Another in-process check along the build of this machine, such as Pre start up."
          onClick={onNew}
        />
      )}
    </DocumentCards>
  );
  if (!onReorder) return cards;
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={onDragEnd}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            'To change the order, press Space or Enter on the handle, move the card with the arrow keys, then press Space or Enter to drop it, or Escape to cancel.',
        },
      }}
    >
      <SortableContext items={ids} strategy={rectSortingStrategy}>
        {cards}
      </SortableContext>
    </DndContext>
  );
}

type CardProps = {
  check: TemplateSummary;
  /** Its place in the order they are done (1, 2…). */
  number: number;
  canWrite: boolean;
  sortable: boolean;
};

function QualityCheckCard({ check, number, canWrite, sortable }: CardProps) {
  if (!sortable) return <CardBody check={check} number={number} canWrite={canWrite} />;
  return <SortableCard check={check} number={number} canWrite={canWrite} />;
}

function SortableCard({ check, number, canWrite }: Omit<CardProps, 'sortable'>) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: check.id });
  return (
    <CardBody
      check={check}
      number={number}
      canWrite={canWrite}
      itemRef={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      dragging={isDragging}
      handle={
        // Above the title's link, which covers the card. `touch-none` lets a finger drag it.
        <button
          ref={setActivatorNodeRef}
          type="button"
          aria-label={`Move ${check.name || 'Untitled quality check'}`}
          {...attributes}
          {...listeners}
          className="relative z-10 -my-1 -ml-2 flex h-8 w-7 shrink-0 cursor-grab touch-none items-center justify-center rounded text-ink-500 hover:bg-ink-100 hover:text-ink-700 active:cursor-grabbing pointer-coarse:h-10 pointer-coarse:w-9"
        >
          <GripVertical size={16} aria-hidden="true" />
        </button>
      }
    />
  );
}

type BodyProps = Omit<CardProps, 'sortable'> & {
  itemRef?: (element: HTMLElement | null) => void;
  style?: CSSProperties;
  dragging?: boolean;
  handle?: ReactNode;
};

function CardBody({ check, number, canWrite, itemRef, style, dragging, handle }: BodyProps) {
  const personName = usePersonName();
  const sections = check.sectionTitles ?? [];
  return (
    <DocumentCard
      href={qualityCheckHref(check.parentId ?? '', check.id)}
      title={check.name || 'Untitled quality check'}
      {...(check.quality?.department && { subtitle: check.quality.department })}
      lead={
        <>
          {handle}
          <span
            aria-hidden="true"
            // Round and in the brand colour, apart from the sections' grey numbered chips.
            className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700 tabular-nums ring-1 ring-brand-200 ring-inset"
          >
            {number}
          </span>
        </>
      }
      publishedRevision={check.publishedRevision}
      unpublishedChanges={canWrite && check.hasUnpublishedChanges}
      parts={{
        label: 'Sections',
        titles: sections,
        untitled: 'Untitled section',
        empty: 'No sections yet.',
        number: sectionNumber,
      }}
      stats={[
        { label: 'Sections', value: String(sections.length) },
        { label: 'Rows', value: String(check.itemCount) },
        { label: 'Time', value: formatHours(check.totalHours ?? 0) },
        {
          label: 'Last edited',
          value: formatDate(check.updatedAt),
          title: personName(check.updatedBy),
        },
      ]}
      {...(itemRef && { itemRef })}
      {...(style && { style })}
      {...(dragging !== undefined && { dragging })}
    />
  );
}
