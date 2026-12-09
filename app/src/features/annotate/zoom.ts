/**
 * The picture viewer's zoom, as numbers: how many times larger than fitted the picture is shown
 * and how far it is moved from the middle of the stage. Pure, so it can be tested without a
 * browser; `usePictureZoom` feeds it the wheel, the fingers and the keys.
 */

export type Size = { width: number; height: number };
export type Point = { x: number; y: number };
/** `scale` 1 is the whole picture fitted in the stage; `x`, `y` move it, in pixels. */
export type View = { scale: number; x: number; y: number };

export const FIT: View = { scale: 1, x: 0, y: 0 };
/** Pictures are stored at most 1600 px on the long edge: beyond this there is only blur. */
export const MAX_SCALE = 8;
/** Where the buttons and the keys stop. */
export const ZOOM_STOPS = [1, 1.5, 2, 3, 4, 6, 8] as const;
/** What a double-click or a double-tap zooms to. */
export const DOUBLE_TAP_SCALE = 2.5;

/** `+ 0` so that a move clamped to nothing is 0, not -0. */
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) + 0;

export function isZoomed(view: View): boolean {
  return view.scale > 1.001;
}

/**
 * The view kept within reach: never smaller than fitted or larger than the limit, and moved no
 * further than its edge to the stage's edge (not at all along a side that still fits).
 */
export function clampView(view: View, picture: Size, stage: Size): View {
  const scale = clamp(view.scale, 1, MAX_SCALE);
  if (scale === 1) return FIT;
  const reachX = Math.max(0, (picture.width * scale - stage.width) / 2);
  const reachY = Math.max(0, (picture.height * scale - stage.height) / 2);
  return { scale, x: clamp(view.x, -reachX, reachX), y: clamp(view.y, -reachY, reachY) };
}

/**
 * Zoomed to `scale` with the spot under `at` staying where it is (`at` is measured from the middle
 * of the stage): what is under the cursor or between the fingers does not slide away.
 */
export function zoomAt(view: View, scale: number, at: Point, picture: Size, stage: Size): View {
  const next = clamp(scale, 1, MAX_SCALE);
  const ratio = next / view.scale;
  return clampView(
    { scale: next, x: at.x - (at.x - view.x) * ratio, y: at.y - (at.y - view.y) * ratio },
    picture,
    stage,
  );
}

export function panBy(view: View, dx: number, dy: number, picture: Size, stage: Size): View {
  return clampView({ scale: view.scale, x: view.x + dx, y: view.y + dy }, picture, stage);
}

/** The next stop in or out from this scale, or the scale itself at either end. */
export function zoomStop(scale: number, direction: 'in' | 'out'): number {
  if (direction === 'in') return ZOOM_STOPS.find((stop) => stop > scale + 0.001) ?? MAX_SCALE;
  return [...ZOOM_STOPS].reverse().find((stop) => stop < scale - 0.001) ?? 1;
}

/**
 * The scale after a turn of the wheel. A pinch on a trackpad arrives as a wheel with Ctrl held
 * and small steps, so it counts for more; a wheel that reports lines is taken as 32 px a line.
 */
export function wheelScale(scale: number, deltaY: number, pinch: boolean, lines = false): number {
  const pixels = lines ? deltaY * 32 : deltaY;
  return clamp(scale * Math.exp(-pixels * (pinch ? 0.01 : 0.0022)), 1, MAX_SCALE);
}

/** "150%": fitted is 100%. */
export function zoomLabel(scale: number): string {
  return `${Math.round(scale * 100)}%`;
}
