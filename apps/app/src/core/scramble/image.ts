/** Face colors in csTimer's default scheme. */
export type FaceColor = 'white' | 'yellow' | 'red' | 'orange' | 'blue' | 'green';

/**
 * A piece of the drawing. `color` is a cube face name when csTimer used one
 * of its six cube colors, otherwise csTimer's own hex value (megaminx faces,
 * clock dials), which the UI maps to its palette.
 */
export type PuzzleShape =
  | { kind: 'polygon'; points: string; color: string }
  | { kind: 'circle'; cx: number; cy: number; r: number; color: string }
  | { kind: 'path'; d: string; color: string };

export type PuzzleDrawing = {
  width: number;
  height: number;
  shapes: PuzzleShape[];
};

const CSTIMER_COLORS: Record<string, FaceColor> = {
  '#fff': 'white',
  '#ffffff': 'white',
  '#ff0': 'yellow',
  '#ffff00': 'yellow',
  '#f00': 'red',
  '#ff0000': 'red',
  '#fa0': 'orange',
  '#f80': 'orange',
  '#ff8800': 'orange',
  '#ffa500': 'orange',
  '#00f': 'blue',
  '#0000ff': 'blue',
  '#0d0': 'green',
  '#0f0': 'green',
  '#00dd00': 'green',
  '#00ff00': 'green',
};

/** csTimer colors that only appear on non-cube puzzles keep their hex. */
const PUZZLE_ONLY_COLORS = new Set(['#37b', '#5cf', '#850']);

function colorOf(attributes: string): string | null {
  const fill =
    /fill:\s*(#[0-9a-fA-F]{3,6})/.exec(attributes)?.[1] ??
    /\bfill="(#[0-9a-fA-F]{3,6})"/.exec(attributes)?.[1];
  if (!fill) return null;
  const key = fill.toLowerCase();
  if (PUZZLE_ONLY_COLORS.has(key)) return key;
  return CSTIMER_COLORS[key] ?? key;
}

const attribute = (attributes: string, name: string) =>
  new RegExp(`\\b${name}="([^"]+)"`).exec(attributes)?.[1];

/**
 * Reads csTimer's SVG (a flat net of polygons, or circles and paths for the
 * clock) into data, so the app can draw it with its own colors on every
 * platform. Text labels are dropped.
 */
export function parsePuzzleSvg(svg: string): PuzzleDrawing | null {
  const size = /<svg[^>]*\bwidth="([\d.]+)"[^>]*\bheight="([\d.]+)"/.exec(svg);
  if (!size) return null;

  const shapes: PuzzleShape[] = [];
  const element = /<(polygon|circle|path)\b([^>]*)\/?>/g;
  for (let match = element.exec(svg); match; match = element.exec(svg)) {
    const [, tag, attributes] = match as unknown as [string, string, string];
    const color = colorOf(attributes);
    if (!color) continue;
    if (tag === 'polygon') {
      const points = attribute(attributes, 'points');
      if (points) shapes.push({ kind: 'polygon', points, color });
    } else if (tag === 'circle') {
      // cx, cy, r and d keep their SVG names: they go straight to the shapes.
      const [centerX, centerY, radius] = ['cx', 'cy', 'r'].map((name) =>
        Number(attribute(attributes, name)),
      );
      if ([centerX, centerY, radius].every(Number.isFinite)) {
        shapes.push({ kind: 'circle', cx: centerX!, cy: centerY!, r: radius!, color });
      }
    } else {
      const pathData = attribute(attributes, 'd');
      if (pathData) shapes.push({ kind: 'path', d: pathData, color });
    }
  }

  return { width: Number(size[1]), height: Number(size[2]), shapes };
}

/**
 * Shrinks a polygon toward its center (factor 0.85 keeps 85% of its size),
 * leaving a gap between neighboring stickers. Points are "x,y x,y ...".
 */
export function insetPolygon(points: string, factor: number): string {
  const corners = points
    .trim()
    .split(/\s+/)
    .map((pair) => pair.split(',').map(Number) as [number, number]);
  const centerX = corners.reduce((sum, [horizontal]) => sum + horizontal, 0) / corners.length;
  const centerY = corners.reduce((sum, [, vertical]) => sum + vertical, 0) / corners.length;
  const round = (value: number) => Math.round(value * 100) / 100;
  return corners
    .map(
      ([horizontal, vertical]) =>
        `${round(centerX + (horizontal - centerX) * factor)},${round(centerY + (vertical - centerY) * factor)}`,
    )
    .join(' ');
}
