import qrcode from 'qrcode-generator';

/** The dark modules of `value`'s QR code as one SVG path, a unit square each, and its width. */
export function qrPath(value: string): { size: number; path: string } {
  // Medium error correction: a print that is creased or marked still scans.
  const code = qrcode(0, 'M');
  code.addData(value);
  code.make();
  const size = code.getModuleCount();
  let path = '';
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      if (code.isDark(row, column)) path += `M${column} ${row}h1v1h-1z`;
    }
  }
  return { size, path };
}
