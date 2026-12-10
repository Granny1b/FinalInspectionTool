import type { Guide, GuideImage } from '@modig/shared';
import clsx from 'clsx';
import {
  CircleAlert,
  GripVertical,
  ImageOff,
  ImagePlus,
  Info,
  type LucideIcon,
} from 'lucide-react';
import type { ButtonHTMLAttributes, Ref } from 'react';
import { useImageUrl } from '../../../lib/images';
import { shownImageId } from '../../annotate/photos';
import { imageCountText } from '../../guides/guide';
import { VERDICT_ICONS, VERDICT_TONES } from '../../guides/verdicts';

/** Publish problems under a section header or row (red, with an icon so it isn't colour only). */
export function IssueNote({ id, messages }: { id: string; messages: string[] }) {
  return (
    <div id={id} className="space-y-0.5 pt-1 pr-2 pb-2 pl-11 text-xs font-medium text-nok-fg">
      {messages.map((message, index) => (
        <p key={index} className="flex items-center gap-1.5">
          <CircleAlert size={13} aria-hidden="true" className="shrink-0" />
          {message}
        </p>
      ))}
    </div>
  );
}

type GuidePicturesProps = {
  guide: Guide | undefined;
  /** What a click does, for screen readers: "Edit guide, row 3.c". */
  label: string;
  /** Opens the guide: the viewer, or the guide editor in the template editor. */
  onOpen: () => void;
  /** Editable: a row without a guide offers to add one. */
  editable?: boolean;
  /** False in the editor's hover-only add button, which the row's keys reach another way. */
  inTabOrder?: boolean;
};

/** How many pictures a row shows before "+2". */
const SHOWN = 3;

/**
 * A row's guide at the end of its line: its first pictures small, with their verdicts, and "+2"
 * when there are more. A guide of words only is an info mark; a row without one offers, to an
 * admin, to add pictures. A click opens the guide.
 */
export function GuidePictures({
  guide,
  label,
  onOpen,
  editable = false,
  inTabOrder = true,
}: GuidePicturesProps) {
  const images = guide?.images ?? [];
  const base = 'flex h-10 shrink-0 items-center gap-1.5 rounded-md px-1 transition-colors';
  if (images.length === 0) {
    if (!guide && !editable) return null;
    return (
      <button
        type="button"
        aria-label={label}
        title={guide ? 'Guide: description only. Click to add pictures' : 'Add pictures'}
        tabIndex={inTabOrder ? undefined : -1}
        data-row-guide=""
        onClick={onOpen}
        className={clsx(
          base,
          'px-2',
          guide
            ? 'text-brand-600 hover:bg-brand-50 hover:text-brand-800'
            : 'text-ink-400 hover:bg-brand-50 hover:text-brand-700',
        )}
      >
        {guide ? <Info size={16} aria-hidden="true" /> : <ImagePlus size={16} aria-hidden="true" />}
      </button>
    );
  }
  const more = images.length - SHOWN;
  return (
    <button
      type="button"
      aria-label={label}
      title={`${imageCountText(images.length)}. Click to open`}
      tabIndex={inTabOrder ? undefined : -1}
      data-row-guide=""
      onClick={onOpen}
      className={clsx(base, 'hover:bg-ink-100')}
    >
      {images.slice(0, SHOWN).map((image, index) => (
        <GuideThumb
          key={`${index}-${image.imageId}`}
          image={image}
          // A narrow sheet shows the first one only.
          className={index > 0 ? 'hidden @min-[36rem]:flex' : undefined}
        />
      ))}
      {/* A narrow sheet shows the first one and how many more; a wide one the first three. */}
      {images.length > 1 && (
        <span className="text-xs font-medium text-ink-500 tabular-nums @min-[36rem]:hidden">
          +{images.length - 1}
        </span>
      )}
      {more > 0 && (
        <span className="hidden text-xs font-medium text-ink-500 tabular-nums @min-[36rem]:inline">
          +{more}
        </span>
      )}
    </button>
  );
}

/** One picture of a guide, small, with its verdict as a dot of its colour and symbol. */
function GuideThumb({ image, className }: { image: GuideImage; className?: string | undefined }) {
  const url = useImageUrl(shownImageId(image));
  const Icon = VERDICT_ICONS[image.verdict];
  return (
    <span
      className={clsx(
        'relative flex h-9 w-12 items-center justify-center rounded border border-ink-200 bg-ink-50',
        className,
      )}
    >
      {url.data ? (
        <img
          src={url.data}
          loading="lazy"
          decoding="async"
          crossOrigin="anonymous"
          alt=""
          className="size-full rounded-[3px] object-cover"
        />
      ) : url.isError ? (
        <ImageOff size={13} aria-hidden="true" className="text-ink-400" />
      ) : null}
      {image.verdict !== 'info' && (
        <span
          data-verdict={image.verdict}
          className={clsx(
            'absolute -right-1 -bottom-1 flex size-3.5 items-center justify-center rounded-full ring-1 ring-inset',
            VERDICT_TONES[image.verdict],
          )}
        >
          <Icon size={9} strokeWidth={3.5} aria-hidden="true" />
        </span>
      )}
    </span>
  );
}

/** "2 rows with a guide", for a section's band: nothing when there is none. */
export function guideCountText(count: number): string {
  return count === 0 ? '' : count === 1 ? ' · 1 guide' : ` · ${count} guides`;
}

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: LucideIcon;
  label: string;
};

export function IconButton({ icon: Icon, label, className, ...props }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={clsx(
        'flex size-7 shrink-0 items-center justify-center rounded-md text-ink-500 transition-colors hover:bg-ink-100 hover:text-ink-900',
        className,
      )}
      {...props}
    >
      <Icon size={15} aria-hidden="true" />
    </button>
  );
}

type DragHandleProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  ref?: Ref<HTMLButtonElement>;
};

/**
 * Grip in the sheet's left gutter. `touch-none` lets a finger drag it on a tablet without
 * scrolling the page; everywhere else the page still scrolls normally.
 */
export function DragHandle({ label, className, ref, ...props }: DragHandleProps) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      className={clsx(
        'absolute -left-7 flex h-7 w-6 cursor-grab touch-none items-center justify-center rounded text-ink-500 transition-opacity hover:bg-ink-100 hover:text-ink-700 focus-visible:opacity-100 active:cursor-grabbing',
        className,
      )}
      {...props}
    >
      <GripVertical size={16} aria-hidden="true" />
    </button>
  );
}
