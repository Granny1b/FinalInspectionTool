import { finalInspectionTitle, type TemplateDraftInput } from '@modig/shared';
import clsx from 'clsx';
import { memo } from 'react';
import { Link } from 'react-router';
import { Field, INPUT } from '../../components/Field';
import { PhotoFrame } from '../../components/PhotoField';
import { Detail, FrontPageFrame } from './FrontPage';
import { templateOverviewHref } from './queries';

/** The name input; publish problems about the name jump here. */
export const FINAL_NAME_ID = 'final-inspection-name';

type Props = {
  /** The machine template the final inspection is kept under, when it still has one. */
  templateId: string | undefined;
  /** What sets it apart from the machine template's other final inspections: "Start-up". */
  name: string;
  modelName: string;
  /** The machine template's picture. */
  coverImageId: string | undefined;
  /** The revision the draft will be published as. */
  revision: number;
  /** Shown while publish problems are highlighted and the name is blank. */
  nameError: string | undefined;
  onChange: (patch: Partial<TemplateDraftInput>) => void;
};

/**
 * A final inspection's front page in its editor, beside the revision history as a quality
 * check's and an assembly instruction's: what a printed final inspection opens with. Its Name is
 * its own, edited here and published with the checklist (it is called "Final inspection –
 * Start-up"). The model and the picture are its machine template's, so they are shown, not
 * edited, with the way to where they are changed. Memoised: the editor re-renders on every
 * keystroke in the checklist.
 */
export const FinalFrontCard = memo(function FinalFrontCard({
  templateId,
  name,
  modelName,
  coverImageId,
  revision,
  nameError,
  onChange,
}: Props) {
  return (
    <FrontPageFrame revisionLabel={`Draft – Rev ${revision}`}>
      <PhotoFrame imageId={coverImageId} noun="cover photo" />
      <div className="flex flex-col gap-y-4">
        <Field
          id={FINAL_NAME_ID}
          label="Name"
          hint={
            name.trim()
              ? `It is called “${finalInspectionTitle(name)}”.`
              : 'What it covers, e.g. Start-up, or the machine’s name.'
          }
          error={nameError}
        >
          {(control) => (
            <input
              {...control}
              maxLength={200}
              autoComplete="off"
              value={name}
              onChange={(event) => onChange({ name: event.target.value })}
              className={clsx(INPUT, 'h-9')}
            />
          )}
        </Field>
        <dl className="grid content-start gap-y-4 text-sm">
          <Detail label="Machine model">{modelName}</Detail>
        </dl>
        {templateId && (
          <p className="mt-auto text-xs text-ink-500">
            The model and the picture are the machine template’s.{' '}
            <Link
              to={templateOverviewHref(templateId)}
              className="font-medium text-brand-700 underline-offset-2 hover:underline"
            >
              Change them on Overview
            </Link>
          </p>
        )}
      </div>
    </FrontPageFrame>
  );
});
