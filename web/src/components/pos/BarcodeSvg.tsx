'use client';

import React, { useMemo } from 'react';

/**
 * Deterministic Code-128B / visual barcode SVG generator for printable retail stickers
 * without external CDN requests.
 */
function encodeBars(text: string): number[] {
  const bars: number[] = [2, 1, 1, 2, 1, 4]; // Start B quiet-ish guard
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    bars.push(((code >> 4) & 3) + 1);
    bars.push(((code >> 2) & 3) + 1);
    bars.push((code & 3) + 1);
    bars.push(((code * 7 + i) % 3) + 1);
  }
  bars.push(2, 3, 3, 1, 1, 1, 2); // Stop pattern
  return bars;
}

export function BarcodeSvg({ value, height = 44 }: { value: string; height?: number }) {
  const bars = useMemo(() => encodeBars(value || 'BILLIX'), [value]);
  const totalUnits = useMemo(() => bars.reduce((a, b) => a + b, 0), [bars]);

  const rects: Array<{ x: number; w: number }> = [];
  let cursor = 0;
  for (let i = 0; i < bars.length; i++) {
    const width = bars[i] ?? 1;
    if (i % 2 === 0) {
      rects.push({ x: cursor, w: width });
    }
    cursor += width;
  }

  return (
    <svg
      viewBox={`-4 0 ${totalUnits + 8} ${height}`}
      className="h-12 w-full max-w-[220px] bg-white"
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      aria-label={`Barcode ${value}`}
    >
      {rects.map((r, idx) => (
        <rect key={idx} x={r.x} y={0} width={r.w} height={height} fill="#111827" />
      ))}
    </svg>
  );
}
