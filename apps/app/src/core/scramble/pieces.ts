import type { PuzzleId } from './index';
import type { PuzzleDrawing, PuzzleShape } from './image';

/** A sticker: its outline, already inset, and the radius that rounds it back to size. */
export type Sticker = { d: string; color: string; corner: number };

/**
 * The scrambled puzzle as it is drawn: a dark body, and rounded stickers on
 * it. `body` is drawn filled and stroked with twice `BODY_REACH`, so it joins
 * up around the stickers and between them. A cube has one body per face, for
 * an even edge; the others, one per sticker.
 */
export type PuzzlePieces = {
  box: { x: number; y: number; width: number; height: number };
  body: string[];
  stickers: Sticker[];
};

/** How far the body reaches around a sticker, in the drawing's units. */
export const BODY_REACH = 4;
/** Roundest corner of a sticker; small ones get less. */
const CORNER = 4.5;
/** Extra room between the faces of a cube, so each reads on its own. */
const FACE_SPREAD = 8;
/** Between square-1's middle slice and the layer whose corners reach past it. */
const SLICE_GAP = 16;
/**
 * csTimer draws cube stickers 30 units apart, and leaves a ninth of a face's
 * side between faces: 10 units on a 3x3, 23.3 on a 7x7.
 */
const CELL = 30;
const FACE_GAP = CELL / 9;

const CUBE_LAYERS: Partial<Record<PuzzleId, number>> = {
  '222': 2,
  '333': 3,
  '444': 4,
  '555': 5,
  '666': 6,
  '777': 7,
};

type Point = [number, number];

const round = (value: number) => Math.round(value * 100) / 100;
const pathOf = (points: Point[]) =>
  `M${points.map(([x, y]) => `${round(x)} ${round(y)}`).join('L')}Z`;

const pointsOf = (shape: Extract<PuzzleShape, { kind: 'polygon' }>): Point[] =>
  shape.points
    .trim()
    .split(/\s+/)
    .map((pair) => pair.split(',').map(Number) as Point);

function middleOf(points: Point[]): Point {
  const sum = points.reduce<Point>(([x, y], point) => [x + point[0], y + point[1]], [0, 0]);
  return [sum[0] / points.length, sum[1] / points.length];
}

const next = (points: Point[], index: number) => points[(index + 1) % points.length]!;
const before = (points: Point[], index: number) =>
  points[(index + points.length - 1) % points.length]!;

/** 1 when the points go around one way, -1 the other. */
function windingOf(points: Point[]): 1 | -1 {
  const area = points.reduce((sum, [x, y], index) => {
    const [nextX, nextY] = next(points, index);
    return sum + x * nextY - nextX * y;
  }, 0);
  return area < 0 ? -1 : 1;
}

function isConvex(points: Point[], winding: 1 | -1): boolean {
  return points.every(([x, y], index) => {
    const [beforeX, beforeY] = before(points, index);
    const [nextX, nextY] = next(points, index);
    return winding * ((x - beforeX) * (nextY - y) - (y - beforeY) * (nextX - x)) > -1e-6;
  });
}

/** Distance from the middle to the nearest edge. */
function inradius(points: Point[], [middleX, middleY]: Point): number {
  return points.reduce((nearest, [x, y], index) => {
    const [nextX, nextY] = next(points, index);
    const length = Math.hypot(nextX - x, nextY - y);
    if (length < 1e-6) return nearest;
    const distance = Math.abs((nextX - x) * (y - middleY) - (x - middleX) * (nextY - y)) / length;
    return Math.min(nearest, distance);
  }, Infinity);
}

/** Moves every edge of a convex polygon inward by the same distance. */
function insetEdges(points: Point[], distance: number, winding: 1 | -1): Point[] {
  const edge = (from: Point, to: Point) => {
    const deltaX = to[0] - from[0];
    const deltaY = to[1] - from[1];
    const length = Math.hypot(deltaX, deltaY) || 1;
    return {
      x: from[0] - (winding * deltaY * distance) / length,
      y: from[1] + (winding * deltaX * distance) / length,
      deltaX,
      deltaY,
    };
  };
  return points.map((point, index) => {
    const first = edge(before(points, index), point);
    const second = edge(point, next(points, index));
    const cross = first.deltaX * second.deltaY - first.deltaY * second.deltaX;
    if (Math.abs(cross) < 1e-6) return [second.x, second.y];
    const along =
      ((second.x - first.x) * second.deltaY - (second.y - first.y) * second.deltaX) / cross;
    return [first.x + first.deltaX * along, first.y + first.deltaY * along];
  });
}

/** Shrinks a polygon toward its middle by a fixed distance at each point. */
function shrink(points: Point[], [middleX, middleY]: Point, distance: number): Point[] {
  return points.map(([x, y]) => {
    const length = Math.hypot(x - middleX, y - middleY) || 1;
    const keep = Math.max(0, 1 - distance / length);
    return [middleX + (x - middleX) * keep, middleY + (y - middleY) * keep];
  });
}

/** Inset by the corner's radius, to be stroked in its own color: rounded, same size. */
function stickerOf(points: Point[], color: string): Sticker {
  const middle = middleOf(points);
  const winding = windingOf(points);
  const corner = Math.min(CORNER, inradius(points, middle) * 0.4);
  if (isConvex(points, winding)) {
    return { d: pathOf(insetEdges(points, corner, winding)), color, corner: round(corner) };
  }
  // A dented sticker (square-1's corners) has edges an even inset would cross.
  const small = Math.min(1.5, corner);
  return { d: pathOf(shrink(points, middle, small)), color, corner: round(small) };
}

const isUpright = (points: Point[]) =>
  points.length === 4 &&
  new Set(points.map(([x]) => Math.round(x))).size === 2 &&
  new Set(points.map(([, y]) => Math.round(y))).size === 2;

/** How far each bar of square-1's middle slice moves, away from its layer. */
function sliceSteps(polygons: Point[][], middleX: number): Map<Point[], number> {
  const steps = new Map<Point[], number>();
  const bars = polygons.filter(isUpright);
  for (const bar of bars) {
    const left = bar[0]![0] < middleX;
    const layer = polygons
      .filter((points) => !isUpright(points) && points[0]![0] < middleX === left)
      .flatMap((points) => points.map(([, y]) => y));
    if (layer.length === 0) continue;
    const heights = bar.map(([, y]) => y);
    const [top, bottom] = [Math.min(...layer), Math.max(...layer)];
    const above = Math.min(...heights) + Math.max(...heights) < top + bottom;
    steps.set(
      bar,
      above
        ? Math.min(0, top - SLICE_GAP - Math.max(...heights))
        : Math.max(0, bottom + SLICE_GAP - Math.min(...heights)),
    );
  }
  return steps;
}

/** Turns csTimer's flat drawing into the body and the stickers to draw. */
export function puzzlePieces(drawing: PuzzleDrawing, puzzle: PuzzleId): PuzzlePieces {
  const layers = CUBE_LAYERS[puzzle];
  const outlines = new Map<PuzzleShape, Point[]>();
  for (const shape of drawing.shapes) {
    if (shape.kind === 'polygon') outlines.set(shape, pointsOf(shape));
  }
  const steps =
    puzzle === 'sq1'
      ? sliceSteps([...outlines.values()], drawing.width / 2)
      : new Map<Point[], number>();

  const body: string[] = [];
  /** The faces of a cube: the box around each one's stickers. */
  const faces = new Map<string, { left: number; top: number; right: number; bottom: number }>();
  const stickers: Sticker[] = [];
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  const reach = (x: number, y: number, by: number) => {
    left = Math.min(left, x - by);
    top = Math.min(top, y - by);
    right = Math.max(right, x + by);
    bottom = Math.max(bottom, y + by);
  };

  for (const shape of drawing.shapes) {
    if (shape.kind === 'circle') {
      const { cx, cy, r } = shape;
      const d = `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
      stickers.push({ d, color: shape.color, corner: 0 });
      continue;
    }
    if (shape.kind === 'path') {
      stickers.push({ d: shape.d, color: shape.color, corner: 0 });
      continue;
    }
    const outline = outlines.get(shape)!;
    const [middleX, middleY] = middleOf(outline);
    const pitch = layers ? layers * (CELL + FACE_GAP) : Infinity;
    const shiftX = layers ? Math.floor(middleX / pitch) * FACE_SPREAD : 0;
    const shiftY =
      (layers ? Math.floor(middleY / pitch) * FACE_SPREAD : 0) + (steps.get(outline) ?? 0);
    const points = outline.map<Point>(([x, y]) => [x + shiftX, y + shiftY]);
    for (const [x, y] of points) reach(x, y, BODY_REACH);
    stickers.push(stickerOf(points, shape.color));
    if (!layers) {
      body.push(pathOf(points));
      continue;
    }
    const key = `${shiftX},${shiftY}`;
    const face = faces.get(key) ?? {
      left: Infinity,
      top: Infinity,
      right: -Infinity,
      bottom: -Infinity,
    };
    for (const [x, y] of points) {
      face.left = Math.min(face.left, x);
      face.top = Math.min(face.top, y);
      face.right = Math.max(face.right, x);
      face.bottom = Math.max(face.bottom, y);
    }
    faces.set(key, face);
  }
  for (const face of faces.values()) {
    body.push(
      pathOf([
        [face.left, face.top],
        [face.right, face.top],
        [face.right, face.bottom],
        [face.left, face.bottom],
      ]),
    );
  }

  // The clock has no straight-edged stickers: its drawing is already whole.
  const box =
    body.length === 0
      ? { x: 0, y: 0, width: drawing.width, height: drawing.height }
      : { x: left, y: top, width: right - left, height: bottom - top };
  return { box, body, stickers };
}
