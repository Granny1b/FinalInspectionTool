import type { PublishIssue, Section } from '@modig/shared';
import { useMemo, type JSX } from 'react';
import { AssemblyView } from '../../assembly/AssemblyView';
import type { FlagTarget } from '../../changeRequests/FlagStepDialog';
import { QualityChecklistView } from '../../qualityChecks/QualityChecklistView';
import { EditableDocument } from './EditableDocument';
import type { DocumentVariant } from './variant';
import { indexIssues } from './issues';
import { SHEET } from './layout';
import { ReadOnlyDocument } from './ReadOnlyDocument';

export type TemplateDocumentProps = {
  sections: Section[];
  /** Omit for read-only rendering (inspectors, published revisions). */
  onChange?: (sections: Section[]) => void;
  /** Publish problems to highlight (red outline + message) on the matching section/row. */
  issues?: PublishIssue[];
  /**
   * Editable only: the open guide editor holds changes that aren't in `sections` yet, so the page's
   * leave guard can ask before they are lost.
   */
  onEditorDirtyChange?: (dirty: boolean) => void;
  /** A final inspection's checklist (the default), or a quality check's rows as cards. */
  variant?: DocumentVariant;
  /**
   * Editable only, for a machine's own checklist: the rows with a result in the check. Deleting
   * one asks first, as its result goes with it.
   */
  protectedRows?: ReadonlySet<string>;
  /** Read-only assembly instruction: where its steps are flagged for change from. */
  flagFor?: FlagTarget | undefined;
};

/**
 * The checklist as one sheet, edited in place (brief §5.2). A final inspection's is a list of its
 * checkpoints with each row's guide at the end of its line (its pictures small, or an offer to add
 * some): what a template holds. The comment, status and responsible an inspector fills in are
 * not drawn; the print preview shows the paper. A row's guide opens from there: in the guide
 * editor when editable, else in the viewer.
 *
 * DOM hooks for the page: each section root has `id="section-{sectionId}"` and (when editable)
 * its title input `data-section-title={sectionId}`; each row root has `id="row-{itemId}"` and its
 * text input `data-item-text={itemId}`.
 */
export function TemplateDocument({
  sections,
  onChange,
  issues,
  onEditorDirtyChange,
  variant = 'final',
  protectedRows,
  flagFor,
}: TemplateDocumentProps): JSX.Element {
  const issueIndex = useMemo(() => indexIssues(issues ?? []), [issues]);
  return (
    // The sheet adapts to its own width (container queries), not the viewport's.
    <div className="@container">
      <div className={SHEET}>
        {onChange ? (
          <EditableDocument
            sections={sections}
            onChange={onChange}
            issues={issueIndex}
            onEditorDirtyChange={onEditorDirtyChange}
            variant={variant}
            protectedRows={protectedRows}
          />
        ) : variant === 'assembly' ? (
          <AssemblyView sections={sections} issues={issueIndex} flagFor={flagFor} />
        ) : variant === 'quality' ? (
          <QualityChecklistView sections={sections} issues={issueIndex} />
        ) : (
          <ReadOnlyDocument sections={sections} issues={issueIndex} />
        )}
      </div>
    </div>
  );
}
