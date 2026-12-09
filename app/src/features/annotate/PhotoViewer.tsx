import type { AnnotatedImage } from '@modig/shared';
import clsx from 'clsx';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ImageOff,
  LoaderCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Button } from '../../components/Button';
import { useImageUrl } from '../../lib/images';
import { downloadPicture, pictureFileName } from './download';
import { shownImageId } from './photos';
import { usePictureZoom } from './usePictureZoom';
import { MAX_SCALE, zoomLabel } from './zoom';

const STEP = 'px-2 aria-disabled:pointer-events-none aria-disabled:opacity-50';
/** A button of the zoom control, on the dark stage in both themes. */
const ZOOM_BUTTON =
  'flex h-9 min-w-9 items-center justify-center rounded-md px-2 text-on-stage transition-colors hover:bg-white/15 aria-disabled:pointer-events-none aria-disabled:opacity-40';
/** How far an arrow key moves a zoomed picture. */
const KEY_PAN_PX = 96;

type Props = {
  photo: AnnotatedImage;
  /** "Photo 2" */
  title: string;
  /** What the photos belong to, under the title. */
  label: string;
  onClose: () => void;
  /** Shown before the caption, e.g. a guide image's verdict. */
  badge?: ReactNode;
  /** Stepping through a set (the guide viewer): ← / → and the buttons show the neighbours. */
  browse?: { index: number; count: number; onStep: (index: number) => void };
};

/**
 * A photo with its marks (the flattened copy), large, read-only; Escape or Close closes it.
 * Download saves it as it is shown, marks included, as a JPEG.
 *
 * It can be zoomed: the wheel or a pinch, a double-click or double-tap on a spot, the buttons on
 * the stage, or + and − (0 fits it again). A zoomed picture is moved by dragging it or with the
 * arrow keys, which is why ← / → only step to the neighbours while it is fitted.
 */
export function PhotoViewer({ photo, title, label, onClose, badge, browse }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const url = useImageUrl(shownImageId(photo));
  const previous = browse && browse.index > 0 ? browse.index - 1 : null;
  const next = browse && browse.index < browse.count - 1 ? browse.index + 1 : null;
  const [saving, setSaving] = useState<'idle' | 'busy' | 'failed'>('idle');
  // Taken apart here: what is given to `ref` must not come off the same object as the rest.
  const { setStage, setPicture, ...zoom } = usePictureZoom(shownImageId(photo));

  async function download() {
    if (!url.data) return;
    setSaving('busy');
    try {
      await downloadPicture(url.data, pictureFileName(title, label));
      setSaving('idle');
    } catch {
      setSaving('failed');
    }
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  function onKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    // The page behind the modal never sees its keys (a checklist row would take "1" as OK).
    event.stopPropagation();
    // With Ctrl or ⌘ these are the browser's own (its zoom, back and forward).
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const act = keyAction(event.key);
    if (!act) return;
    event.preventDefault();
    act();
  }

  function keyAction(key: string): (() => void) | null {
    if (key === '+' || key === '=') return zoom.zoomIn;
    if (key === '-' || key === '_') return zoom.zoomOut;
    if (key === '0') return zoom.reset;
    if (zoom.zoomed) {
      // The key says which way to look: the picture goes the other way.
      if (key === 'ArrowLeft') return () => zoom.pan(KEY_PAN_PX, 0);
      if (key === 'ArrowRight') return () => zoom.pan(-KEY_PAN_PX, 0);
      if (key === 'ArrowUp') return () => zoom.pan(0, KEY_PAN_PX);
      if (key === 'ArrowDown') return () => zoom.pan(0, -KEY_PAN_PX);
      return null;
    }
    const to = key === 'ArrowLeft' ? previous : key === 'ArrowRight' ? next : null;
    return to === null ? null : () => browse?.onStep(to);
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      data-photo-viewer=""
      onClose={onClose}
      onKeyDown={onKeyDown}
      className="m-auto h-[calc(100dvh-2rem)] max-h-none w-[min(80rem,calc(100vw-2rem))] max-w-none overflow-hidden rounded-xl border border-ink-200 bg-overlay p-0 text-ink-900 shadow-xl backdrop:bg-scrim/30 dark:border-ink-300 dark:backdrop:bg-scrim/70"
    >
      <div className="flex h-full flex-col">
        <header className="border-b border-ink-200 px-4 py-2.5">
          <h2 id={titleId} className="truncate text-sm font-semibold text-ink-900">
            {title}
          </h2>
          <p className="truncate text-xs text-ink-500">{label}</p>
        </header>
        <div className="relative min-h-0 flex-1 bg-stage">
          {/* The zoom buttons are beside this, not in it: a captured pointer takes the clicks. */}
          <div
            ref={setStage}
            data-zoom-stage=""
            data-zoomed={zoom.zoomed || undefined}
            onPointerDown={zoom.onPointerDown}
            onPointerMove={zoom.onPointerMove}
            onPointerUp={zoom.onPointerUp}
            onPointerCancel={zoom.onPointerUp}
            className={clsx(
              'flex size-full touch-none items-center justify-center overflow-hidden p-4 select-none',
              url.data &&
                (zoom.zoomed
                  ? zoom.dragging
                    ? 'cursor-grabbing'
                    : 'cursor-grab'
                  : 'cursor-zoom-in'),
            )}
          >
            {url.data ? (
              <img
                ref={setPicture}
                src={url.data}
                crossOrigin="anonymous"
                alt={photo.caption ?? title}
                draggable={false}
                style={{
                  transform: `translate3d(${zoom.view.x}px, ${zoom.view.y}px, 0) scale(${zoom.view.scale})`,
                }}
                className={clsx(
                  'max-h-full max-w-full object-contain shadow-lg',
                  zoom.gliding &&
                    'transition-transform duration-150 ease-out motion-reduce:transition-none',
                )}
              />
            ) : url.isError ? (
              <p className="flex items-center gap-2 text-sm text-on-stage">
                <ImageOff size={18} aria-hidden="true" />
                The photo couldn’t be loaded.
              </p>
            ) : (
              <LoaderCircle
                size={22}
                aria-label="Loading photo"
                className="animate-spin text-on-stage-muted"
              />
            )}
          </div>
          {url.data && (
            <div
              role="group"
              aria-label="Zoom"
              className={clsx(
                'absolute right-3 bottom-3 flex items-center gap-0.5 rounded-lg border border-white/20 bg-scrim/75 p-0.5 shadow-lg backdrop-blur-sm',
                // Fingers pinch and double-tap: only the level is shown, once there is one to undo.
                !zoom.zoomed && 'pointer-coarse:hidden',
              )}
            >
              {/* aria-disabled at the ends: a disabled button would drop the keyboard focus. */}
              <button
                type="button"
                aria-label="Zoom out"
                aria-keyshortcuts="-"
                title="Zoom out (−)"
                aria-disabled={!zoom.zoomed || undefined}
                onClick={zoom.zoomOut}
                className={clsx(ZOOM_BUTTON, 'pointer-coarse:hidden')}
              >
                <ZoomOut size={18} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={`Zoom ${zoomLabel(zoom.view.scale)}, fit the picture`}
                aria-keyshortcuts="0"
                title="Fit the picture (0)"
                onClick={zoom.reset}
                className={clsx(
                  ZOOM_BUTTON,
                  'min-w-14 text-xs font-medium tabular-nums pointer-coarse:h-11 pointer-coarse:min-w-16 pointer-coarse:text-sm',
                )}
              >
                {zoomLabel(zoom.view.scale)}
              </button>
              <button
                type="button"
                aria-label="Zoom in"
                aria-keyshortcuts="+"
                title="Zoom in (+)"
                aria-disabled={zoom.view.scale >= MAX_SCALE || undefined}
                onClick={zoom.zoomIn}
                className={clsx(ZOOM_BUTTON, 'pointer-coarse:hidden')}
              >
                <ZoomIn size={18} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
        <footer className="flex flex-wrap items-center gap-3 border-t border-ink-200 px-4 py-3">
          <div className="flex min-w-0 flex-1 basis-60 items-center gap-3">
            {badge}
            <p className="min-w-0 text-sm text-ink-700">{photo.caption}</p>
          </div>
          {browse && (
            <div className="flex items-center gap-1">
              {/* aria-disabled at the ends: a disabled button would drop the keyboard focus. */}
              <Button
                variant="secondary"
                aria-label="Previous"
                aria-keyshortcuts="ArrowLeft"
                title="Previous (←)"
                aria-disabled={previous === null || undefined}
                onClick={() => previous !== null && browse.onStep(previous)}
                className={STEP}
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </Button>
              <span className="min-w-12 text-center text-xs text-ink-500 tabular-nums">
                {browse.index + 1} / {browse.count}
              </span>
              <Button
                variant="secondary"
                aria-label="Next"
                aria-keyshortcuts="ArrowRight"
                title="Next (→)"
                aria-disabled={next === null || undefined}
                onClick={() => next !== null && browse.onStep(next)}
                className={STEP}
              >
                <ChevronRight size={16} aria-hidden="true" />
              </Button>
            </div>
          )}
          {saving === 'failed' && (
            <p role="alert" className="text-xs font-medium text-nok-fg">
              It could not be downloaded.
            </p>
          )}
          <Button
            variant="secondary"
            onClick={() => void download()}
            disabled={!url.data || saving === 'busy'}
          >
            {saving === 'busy' ? (
              <LoaderCircle size={16} aria-hidden="true" className="animate-spin" />
            ) : (
              <Download size={16} aria-hidden="true" />
            )}
            Download
          </Button>
          <form method="dialog">
            <Button type="submit" variant="secondary">
              Close
            </Button>
          </form>
        </footer>
      </div>
    </dialog>
  );
}
