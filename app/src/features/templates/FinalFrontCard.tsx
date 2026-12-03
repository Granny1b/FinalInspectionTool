import { memo } from 'react';
import { Link } from 'react-router';
import { PhotoFrame } from '../../components/PhotoField';
import { Detail, FrontPageFrame } from './FrontPage';
import { templateOverviewHref } from './queries';

type Props = {
  /** The machine template the final inspection belongs to. */
  templateId: string;
  /** "Final inspection – RigiMill MG". */
  title: string;
  modelName: string;
  coverImageId: string | undefined;
  /** The revision the draft will be published as. */
  revision: number;
};

/**
 * A final inspection's front page in its editor, beside the revision history as a quality
 * check's and an assembly instruction's: what a printed final inspection opens with. All of it is
 * its machine template's (the name it is called after, the model, the picture), so it is shown,
 * not edited, with the way to where it is changed. Memoised: the editor re-renders on every
 * keystroke in the checklist.
 */
export const FinalFrontCard = memo(function FinalFrontCard({
  templateId,
  title,
  modelName,
  coverImageId,
  revision,
}: Props) {
  return (
    <FrontPageFrame revisionLabel={`Draft – Rev ${revision}`}>
      <PhotoFrame imageId={coverImageId} noun="cover photo" />
      <div className="flex flex-col gap-y-4">
        <dl className="grid content-start gap-y-4 text-sm">
          <Detail label="Title">{title}</Detail>
          <Detail label="Machine model">{modelName}</Detail>
        </dl>
        <p className="mt-auto text-xs text-ink-500">
          The name, the model and the picture are the machine template’s.{' '}
          <Link
            to={templateOverviewHref(templateId)}
            className="font-medium text-brand-700 underline-offset-2 hover:underline"
          >
            Change them on Overview
          </Link>
        </p>
      </div>
    </FrontPageFrame>
  );
});
