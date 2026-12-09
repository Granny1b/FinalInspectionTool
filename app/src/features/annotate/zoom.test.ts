import { describe, expect, it } from 'vitest';
import {
  FIT,
  MAX_SCALE,
  clampView,
  isZoomed,
  panBy,
  wheelScale,
  zoomAt,
  zoomLabel,
  zoomStop,
} from './zoom';

/** A portrait picture fitted in a wide stage: room at the sides, none above and below. */
const picture = { width: 400, height: 600 };
const stage = { width: 1000, height: 600 };

describe('clampView', () => {
  it('is the fitted view at 100% or less, wherever it was moved', () => {
    expect(clampView({ scale: 1, x: 40, y: -20 }, picture, stage)).toBe(FIT);
    expect(clampView({ scale: 0.4, x: 0, y: 0 }, picture, stage)).toBe(FIT);
  });

  it('never goes past the limit', () => {
    expect(clampView({ scale: 50, x: 0, y: 0 }, picture, stage).scale).toBe(MAX_SCALE);
  });

  it('moves no further than the picture’s edge to the stage’s edge', () => {
    // 2×: 800 × 1200 in 1000 × 600, so it still fits sideways and has 300 px to go up or down.
    expect(clampView({ scale: 2, x: 500, y: 500 }, picture, stage)).toEqual({
      scale: 2,
      x: 0,
      y: 300,
    });
    // 4×: 1600 × 2400, so 300 px sideways and 900 px up or down.
    expect(clampView({ scale: 4, x: -999, y: -999 }, picture, stage)).toEqual({
      scale: 4,
      x: -300,
      y: -900,
    });
    expect(clampView({ scale: 4, x: 120, y: -45 }, picture, stage)).toEqual({
      scale: 4,
      x: 120,
      y: -45,
    });
  });
});

describe('zoomAt', () => {
  it('keeps the spot under the cursor where it is', () => {
    // The spot 100 px below the middle is 100 px into the picture; at 4× it is 400 px in, so the
    // picture moves up 300 px to keep it under the cursor.
    expect(zoomAt(FIT, 4, { x: 0, y: 100 }, picture, stage)).toEqual({ scale: 4, x: 0, y: -300 });
    // And back out again from there.
    const zoomed = zoomAt(FIT, 4, { x: 0, y: 100 }, picture, stage);
    expect(zoomAt(zoomed, 2, { x: 0, y: 100 }, picture, stage)).toEqual({
      scale: 2,
      x: 0,
      y: -100,
    });
  });

  it('zooms about the middle without moving', () => {
    expect(zoomAt(FIT, 3, { x: 0, y: 0 }, picture, stage)).toEqual({ scale: 3, x: 0, y: 0 });
  });

  it('stays within reach and within the limits', () => {
    // Zooming at the far corner would pull the picture's edge inside the stage.
    expect(zoomAt(FIT, 2, { x: 450, y: 290 }, picture, stage)).toEqual({
      scale: 2,
      x: 0,
      y: -290,
    });
    expect(zoomAt(FIT, 99, { x: 0, y: 0 }, picture, stage).scale).toBe(MAX_SCALE);
    expect(zoomAt({ scale: 3, x: 50, y: 50 }, 0.2, { x: 10, y: 10 }, picture, stage)).toBe(FIT);
  });
});

describe('panBy', () => {
  it('moves a zoomed picture, as far as its edge', () => {
    const zoomed = { scale: 4, x: 0, y: 0 };
    expect(panBy(zoomed, 80, -80, picture, stage)).toEqual({ scale: 4, x: 80, y: -80 });
    expect(panBy(zoomed, 5000, 0, picture, stage)).toEqual({ scale: 4, x: 300, y: 0 });
  });

  it('does not move a fitted picture', () => {
    expect(panBy(FIT, 80, 80, picture, stage)).toBe(FIT);
  });
});

describe('zoomStop', () => {
  it('steps through the stops, from between them too', () => {
    expect(zoomStop(1, 'in')).toBe(1.5);
    expect(zoomStop(1.5, 'in')).toBe(2);
    expect(zoomStop(2.5, 'in')).toBe(3);
    expect(zoomStop(2.5, 'out')).toBe(2);
    expect(zoomStop(1.5, 'out')).toBe(1);
  });

  it('stops at the ends', () => {
    expect(zoomStop(MAX_SCALE, 'in')).toBe(MAX_SCALE);
    expect(zoomStop(1, 'out')).toBe(1);
  });
});

describe('wheelScale', () => {
  it('zooms in when the wheel is turned away, out when turned back', () => {
    expect(wheelScale(1, -100, false)).toBeCloseTo(1.246, 3);
    expect(wheelScale(2, 100, false)).toBeCloseTo(1.605, 3);
  });

  it('counts a trackpad pinch and a wheel in lines for more', () => {
    expect(wheelScale(1, -10, true)).toBeCloseTo(1.105, 3);
    expect(wheelScale(1, -3, false, true)).toBeCloseTo(wheelScale(1, -96, false), 6);
  });

  it('stays within the limits', () => {
    expect(wheelScale(1, 5000, false)).toBe(1);
    expect(wheelScale(6, -5000, false)).toBe(MAX_SCALE);
  });
});

describe('isZoomed and zoomLabel', () => {
  it('reads fitted as 100%', () => {
    expect(isZoomed(FIT)).toBe(false);
    expect(isZoomed({ scale: 1.5, x: 0, y: 0 })).toBe(true);
    expect(zoomLabel(1)).toBe('100%');
    expect(zoomLabel(2.5)).toBe('250%');
    expect(zoomLabel(1.2461)).toBe('125%');
  });
});
