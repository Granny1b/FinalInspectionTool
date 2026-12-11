import { useMemo } from 'react';
import { qrPath } from './qr';

/**
 * A QR code of an address, drawn as vectors so it prints sharp at any size. The paper around it
 * is its quiet zone (board-sheet.css keeps it clear).
 */
export function QrCode({ value, label }: { value: string; label: string }) {
  const { size, path } = useMemo(() => qrPath(value), [value]);
  return (
    <svg
      className="board-qr-code"
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      <path d={path} fill="currentColor" />
    </svg>
  );
}
