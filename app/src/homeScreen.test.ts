/**
 * The icons a browser tab and a phone's home screen show: the files the pages and the manifest
 * name exist in the size they claim, and are served before sign-in (a browser fetches a manifest
 * and its icons without the session).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { APP_NAME } from '@modig/shared';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)));
const text = (path: string) => read(path).toString('utf8');

type Manifest = {
  name: string;
  short_name: string;
  icons: { src: string; sizes: string; type: string; purpose: string }[];
};
const manifest = JSON.parse(text('public/manifest.json')) as Manifest;
const config = JSON.parse(text('public/staticwebapp.config.json')) as {
  routes: { route: string; allowedRoles?: string[] }[];
};

/** Width and height from a PNG's header. */
function pngSize(path: string): string {
  const png = read(path);
  expect(png.subarray(1, 4).toString('latin1'), path).toBe('PNG');
  return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
}

describe('the home screen icon', () => {
  it('is named after the app', () => {
    expect(manifest.name).toBe(APP_NAME);
    // Under an icon there is room for a dozen letters.
    expect(manifest.short_name.length).toBeLessThanOrEqual(12);
  });

  it('has each icon of the manifest, in the size it says', () => {
    expect(manifest.icons.map((icon) => `${icon.sizes} ${icon.purpose}`)).toEqual([
      '192x192 any',
      '512x512 any',
      '512x512 maskable',
    ]);
    for (const icon of manifest.icons) {
      expect(pngSize(`public${icon.src}`), icon.src).toBe(icon.sizes);
    }
    expect(pngSize('public/apple-touch-icon.png')).toBe('180x180');
    expect(pngSize('public/favicon.png')).toBe('64x64');
  });

  it('is linked from the app and from both pages shown before sign-in', () => {
    for (const page of ['index.html', 'public/login.html', 'public/forbidden.html']) {
      const html = text(page);
      expect(html, page).toContain(
        '<link rel="icon" type="image/png" sizes="64x64" href="/favicon.png" />',
      );
      expect(html, page).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png" />');
      expect(html, page).toContain('<link rel="manifest" href="/manifest.json" />');
    }
  });

  it('is served without a session, each file by its exact route', () => {
    const anonymous = config.routes
      .filter((route) => route.allowedRoles?.includes('anonymous'))
      .map((route) => route.route);
    for (const path of [
      '/manifest.json',
      '/favicon.png',
      '/apple-touch-icon.png',
      ...manifest.icons.map((icon) => icon.src),
    ]) {
      expect(anonymous, path).toContain(path);
    }
  });
});
