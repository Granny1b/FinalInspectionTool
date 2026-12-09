import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  DOUBLE_TAP_SCALE,
  FIT,
  clampView,
  isZoomed,
  panBy,
  wheelScale,
  zoomAt,
  zoomStop,
  type Point,
  type Size,
  type View,
} from './zoom';

/** Further than this and a press was a drag, not a tap. */
const TAP_SLOP_PX = 8;
const DOUBLE_TAP_MS = 320;
const DOUBLE_TAP_REACH_PX = 32;

type Measured = { picture: Size; stage: Size; middle: Point };

/**
 * Zooming and moving the picture in the viewer: the wheel (or a trackpad pinch) zooms at the
 * cursor, two fingers pinch, a drag moves a zoomed picture, and a double-click or double-tap
 * zooms in on that spot and back out. `resetKey` is the picture: another one starts fitted.
 *
 * `setStage` and the pointer handlers go on the element the picture is centred in (its buttons
 * must be outside it: a captured pointer would take their clicks) and `setPicture` on the image.
 * Both are callback refs: the elements are state, so the wheel is listened to once there is a
 * stage.
 */
export function usePictureZoom(resetKey: string) {
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const [picture, setPicture] = useState<HTMLImageElement | null>(null);
  const [view, setView] = useState<View>(FIT);
  /** Steps from a button, a key or a double-tap glide; what follows a finger must not lag. */
  const [gliding, setGliding] = useState(false);
  const [dragging, setDragging] = useState(false);
  const pointers = useRef(new Map<number, Point>());
  const travelled = useRef(0);
  const pinched = useRef(false);
  const lastTap = useRef<(Point & { time: number }) | null>(null);

  const [shownKey, setShownKey] = useState(resetKey);
  if (shownKey !== resetKey) {
    setShownKey(resetKey);
    setView(FIT);
    setGliding(false);
  }

  /** The picture as laid out (fitted, before the zoom) and the stage, as they are right now. */
  const measure = useCallback((): Measured | null => {
    if (!stage || !picture || picture.offsetWidth === 0) return null;
    const box = stage.getBoundingClientRect();
    return {
      picture: { width: picture.offsetWidth, height: picture.offsetHeight },
      stage: { width: box.width, height: box.height },
      middle: { x: box.left + box.width / 2, y: box.top + box.height / 2 },
    };
  }, [stage, picture]);

  const change = useCallback(
    (next: (view: View, measured: Measured) => View, glide: boolean) => {
      const measured = measure();
      if (!measured) return;
      setGliding(glide);
      setView((current) => next(current, measured));
    },
    [measure],
  );

  const zoomIn = useCallback(() => {
    change(
      (current, { picture, stage }) =>
        zoomAt(current, zoomStop(current.scale, 'in'), { x: 0, y: 0 }, picture, stage),
      true,
    );
  }, [change]);
  const zoomOut = useCallback(() => {
    change(
      (current, { picture, stage }) =>
        zoomAt(current, zoomStop(current.scale, 'out'), { x: 0, y: 0 }, picture, stage),
      true,
    );
  }, [change]);
  const reset = useCallback(() => {
    setGliding(true);
    setView(FIT);
  }, []);
  const pan = useCallback(
    (dx: number, dy: number) => {
      change((current, { picture, stage }) => panBy(current, dx, dy, picture, stage), true);
    },
    [change],
  );

  // The wheel: React listens passively, and the page must not zoom or scroll instead.
  useEffect(() => {
    if (!stage) return;
    function onWheel(event: WheelEvent) {
      event.preventDefault();
      change((current, { picture, stage: size, middle }) => {
        const scale = wheelScale(current.scale, event.deltaY, event.ctrlKey, event.deltaMode === 1);
        const at = { x: event.clientX - middle.x, y: event.clientY - middle.y };
        return zoomAt(current, scale, at, picture, size);
      }, false);
    }
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [stage, change]);

  // A stage that changes size (the window, a phone turned) keeps the picture within reach.
  useEffect(() => {
    if (!stage || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      const measured = measure();
      if (measured) setView((current) => clampView(current, measured.picture, measured.stage));
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, [stage, measure]);

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (pointers.current.size === 0) {
      travelled.current = 0;
      pinched.current = false;
    }
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size > 1) pinched.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const before = pointers.current.get(event.pointerId);
    if (!before) return;
    const now = { x: event.clientX, y: event.clientY };
    const others = [...pointers.current].filter(([id]) => id !== event.pointerId);
    pointers.current.set(event.pointerId, now);
    travelled.current += Math.hypot(now.x - before.x, now.y - before.y);

    const other = others[0]?.[1];
    if (!other) {
      change(
        (current, { picture, stage }) =>
          panBy(current, now.x - before.x, now.y - before.y, picture, stage),
        false,
      );
      return;
    }
    // Two fingers: the spot between them stays between them as they spread and move.
    const spreadBefore = Math.hypot(before.x - other.x, before.y - other.y);
    const spreadNow = Math.hypot(now.x - other.x, now.y - other.y);
    if (spreadBefore === 0) return;
    const midBefore = { x: (before.x + other.x) / 2, y: (before.y + other.y) / 2 };
    const midNow = { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 };
    change((current, { picture, stage, middle }) => {
      const at = { x: midBefore.x - middle.x, y: midBefore.y - middle.y };
      const zoomed = zoomAt(
        current,
        (current.scale * spreadNow) / spreadBefore,
        at,
        picture,
        stage,
      );
      return panBy(zoomed, midNow.x - midBefore.x, midNow.y - midBefore.y, picture, stage);
    }, false);
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(event.pointerId)) return;
    if (pointers.current.size > 0) return;
    setDragging(false);
    const tapped =
      event.type === 'pointerup' && !pinched.current && travelled.current <= TAP_SLOP_PX;
    if (!tapped) {
      lastTap.current = null;
      return;
    }
    const tap = { x: event.clientX, y: event.clientY, time: event.timeStamp };
    const last = lastTap.current;
    const double =
      last !== null &&
      tap.time - last.time <= DOUBLE_TAP_MS &&
      Math.hypot(tap.x - last.x, tap.y - last.y) <= DOUBLE_TAP_REACH_PX;
    lastTap.current = double ? null : tap;
    if (!double) return;
    change((current, { picture, stage, middle }) => {
      if (isZoomed(current)) return FIT;
      const at = { x: tap.x - middle.x, y: tap.y - middle.y };
      return zoomAt(current, DOUBLE_TAP_SCALE, at, picture, stage);
    }, true);
  }

  return {
    view,
    zoomed: isZoomed(view),
    gliding,
    dragging,
    setStage,
    setPicture,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    zoomIn,
    zoomOut,
    reset,
    pan,
  };
}
