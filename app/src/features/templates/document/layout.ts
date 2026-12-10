/**
 * Column geometry shared by section headers and rows: ref | checkpoint | its guide and controls.
 * The checklist is edited as a list: what the inspector fills in (comment, status, responsible)
 * is not part of a template, so it is not drawn here; the print preview shows the paper.
 */
export const GRID = 'grid grid-cols-[2.25rem_minmax(0,1fr)_auto]';

/** Ref and checkpoint cells. */
export const REF_CELL = 'col-start-1 row-start-1 pl-2 text-sm tabular-nums';
export const TEXT_CELL = 'col-start-2 row-start-1 min-w-0';

/** The row's guide pictures and its controls, at the end of the line. */
export const ROW_CONTROLS = 'col-start-3 row-start-1 flex items-start gap-1 self-start';

/** The white sheet; its left padding is the gutter the drag handles sit in. */
export const SHEET =
  'rounded-lg border border-ink-200 bg-surface px-8 py-8 shadow-xs @min-[52rem]:px-12 @min-[52rem]:py-10';

/** Header band of a section; filled light grey (`HEADER_FILL`) unless it has an issue. */
export const SECTION_HEADER = 'min-h-11 items-center rounded-md border border-ink-200';
export const HEADER_FILL = 'bg-ink-50';

/** One checklist line. */
export const ROW_LINE = 'min-h-12 border-b border-ink-200';

/**
 * Publish problem on a section or row (brief §5.2): red outline and tint. Backgrounds are opaque
 * because the row controls inherit them to cover the cell borders underneath.
 */
export const ISSUE_OUTLINE = 'rounded-sm bg-nok-bg outline-1 -outline-offset-1 outline-nok-fg';
