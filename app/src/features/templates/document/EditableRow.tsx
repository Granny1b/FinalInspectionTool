import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { rowLetter, rowRef, type Item } from '@modig/shared';
import clsx from 'clsx';
import { Copy, Images, Info, Trash2 } from 'lucide-react';
import { memo, useId, type KeyboardEvent } from 'react';
import { ActionMenu } from '../../../components/ActionMenu';
import { rowDndId, type DragData } from './dnd';
import { GRID, ISSUE_OUTLINE, REF_CELL, ROW_CONTROLS, ROW_LINE, TEXT_CELL } from './layout';
import { DragHandle, GuidePictures, IconButton, IssueNote } from './parts';
import { caretAtEdge, swallowHeldBackspace } from './rowKeys';
import type { DocumentActions } from './useDocumentActions';
import type { DragKind } from './useDocumentDnd';

/** Shown on hover and while focus is inside the row (keyboard); always on touch screens. */
const REVEAL =
  'opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 pointer-coarse:opacity-100';

type Props = {
  item: Item;
  sectionId: string;
  sectionIndex: number;
  rowIndex: number;
  issues: string[] | undefined;
  /** What is being dragged (see EditableSection). */
  dragKind: DragKind;
  actions: DocumentActions;
};

/** One checkpoint, edited in place. Memoised: typing in one row re-renders only that row. */
export const EditableRow = memo(function EditableRow({
  item,
  sectionId,
  sectionIndex,
  rowIndex,
  issues,
  dragKind,
  actions,
}: Props) {
  const dragging = dragKind !== null;
  const data: DragData = { type: 'row', sectionId, itemId: item.id };
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: rowDndId(item.id),
    data,
    // While a section is dragged, rows must not be drop targets for it.
    disabled: { droppable: dragKind === 'section' },
  });
  const ref = rowRef(sectionIndex, rowIndex);
  const guideAction = item.guide ? 'Edit' : 'Add';
  const issueId = useId();

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing) return;
    const textarea = event.currentTarget;
    if (event.key === 'Enter') {
      // A checkpoint is one line: Enter never inserts a line break.
      event.preventDefault();
      if (!event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
        actions.insertRowAfter(item.id);
      }
    } else if (event.key === 'Backspace' && textarea.value === '') {
      event.preventDefault();
      // Only a fresh press deletes: holding Backspace to clear a row stops once it is empty.
      if (event.repeat) return;
      actions.deleteRow(item.id);
      swallowHeldBackspace();
    } else if (
      (event.key === 'ArrowUp' || event.key === 'ArrowDown') &&
      !event.shiftKey &&
      caretAtEdge(textarea, event.key === 'ArrowUp' ? 'first' : 'last') &&
      actions.moveFocus({ kind: 'row', itemId: item.id }, event.key === 'ArrowUp' ? 'up' : 'down')
    ) {
      event.preventDefault();
    }
  }

  return (
    <div
      ref={setNodeRef}
      id={`row-${item.id}`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={clsx('group/row relative', issues && ISSUE_OUTLINE, isDragging && 'opacity-40')}
    >
      <DragHandle
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        label={`Move row ${ref}`}
        className={clsx('top-1.5', dragging ? 'opacity-0' : REVEAL)}
      />
      <div
        className={clsx(
          GRID,
          ROW_LINE,
          issues ? 'bg-inherit' : clsx('bg-surface', !dragging && 'hover:bg-ink-50'),
        )}
      >
        <span aria-hidden="true" className={clsx(REF_CELL, 'leading-12 text-ink-500')}>
          {rowLetter(rowIndex)}
        </span>
        <div className={TEXT_CELL}>
          {/* An invisible copy of the text sizes the grid cell, so the textarea grows with it. */}
          <div
            data-value={item.text}
            className="grid min-w-0 grid-cols-[minmax(0,1fr)] text-sm leading-6 after:invisible after:col-start-1 after:row-start-1 after:px-2 after:py-3 after:wrap-break-word after:whitespace-pre-wrap after:content-[attr(data-value)_'_']"
          >
            <textarea
              data-item-text={item.id}
              aria-label={`Row ${ref} text`}
              aria-invalid={issues ? true : undefined}
              aria-describedby={issues ? issueId : undefined}
              rows={1}
              maxLength={1000}
              placeholder="Component - what to check"
              value={item.text}
              onChange={(event) => actions.setText(item.id, event.target.value)}
              onKeyDown={onKeyDown}
              className="col-start-1 row-start-1 resize-none overflow-hidden rounded-sm bg-transparent px-2 py-3 text-ink-900 placeholder:text-ink-500 focus:bg-surface focus-visible:outline-1 focus-visible:-outline-offset-1"
            />
          </div>
          {/* What the guide says, under the checkpoint: a click opens the guide. */}
          {item.guide?.description && (
            <button
              type="button"
              tabIndex={-1}
              onClick={() => actions.openGuide(item.id)}
              title="Edit guide"
              className="-mt-2 mb-2 flex max-w-full items-start gap-1.5 rounded-sm px-2 text-left text-xs leading-5 text-ink-500 hover:text-brand-700"
            >
              <Info size={13} aria-hidden="true" className="mt-[3px] shrink-0" />
              <span className="line-clamp-1 min-w-0">{item.guide.description}</span>
            </button>
          )}
        </div>
        <div className={clsx(ROW_CONTROLS, 'pt-1 pr-1')}>
          <GuidePictures
            guide={item.guide}
            label={`${guideAction} guide, row ${ref}`}
            onOpen={() => actions.openGuide(item.id)}
            editable
          />
          {/* Mouse and keyboard: duplicate and delete as icons, shown on the row in use. */}
          <div
            className={clsx(
              'flex h-10 items-center gap-0.5 pointer-coarse:hidden',
              dragging ? 'opacity-0' : REVEAL,
            )}
          >
            <IconButton
              icon={Copy}
              label={`Duplicate row ${ref}`}
              onClick={() => actions.duplicateRow(item.id)}
            />
            <IconButton
              icon={Trash2}
              label={`Delete row ${ref}`}
              onClick={() => actions.deleteRow(item.id)}
              className="hover:bg-nok-bg hover:text-nok-fg"
            />
          </div>
          {/* Touch: one ⋯ menu instead of a row of small icons on every line. */}
          <div className="hidden pointer-coarse:flex">
            <ActionMenu
              label={`Row ${ref} actions`}
              items={[
                {
                  label: `${guideAction} guide`,
                  icon: Images,
                  onSelect: () => actions.openGuide(item.id),
                },
                { label: 'Duplicate', icon: Copy, onSelect: () => actions.duplicateRow(item.id) },
                {
                  label: 'Delete',
                  icon: Trash2,
                  danger: true,
                  onSelect: () => actions.deleteRow(item.id),
                },
              ]}
            />
          </div>
        </div>
      </div>
      {issues && <IssueNote id={issueId} messages={issues} />}
    </div>
  );
});
