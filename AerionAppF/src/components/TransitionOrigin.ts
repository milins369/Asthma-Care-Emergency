export interface TapOriginRect {
  x: number;
  y: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
  timestamp: number;
}

let latestTapOrigin: TapOriginRect | null = null;

/**
 * Records screen-space coordinates of the tapped button/trigger so opening
 * popups and screens can expand directly out of it and fold back into it.
 */
export function recordTapOrigin(rect: {
  x: number;
  y: number;
  width: number;
  height: number;
}): void {
  const safeW = Math.max(1, rect.width);
  const safeH = Math.max(1, rect.height);
  latestTapOrigin = {
    x: rect.x,
    y: rect.y,
    width: safeW,
    height: safeH,
    cx: rect.x + safeW / 2,
    cy: rect.y + safeH / 2,
    timestamp: Date.now(),
  };
}

/**
 * Returns the most recent tap origin if captured within `maxAgeMs`, else `null`.
 */
export function getRecentTapOrigin(
  maxAgeMs: number = 850,
): TapOriginRect | null {
  if (!latestTapOrigin) {
    return null;
  }
  if (Date.now() - latestTapOrigin.timestamp > maxAgeMs) {
    return null;
  }
  return latestTapOrigin;
}

export function clearTapOrigin(): void {
  latestTapOrigin = null;
}
