/**
 * The cube in volume, as SVG paths. The faces in sight of a cube at rest never
 * cover one another, so one path per color is enough, in any order. While a
 * layer turns the cube is two blocks split by a plane: the one farther from
 * the eye is drawn first. A few paths each (the dark body and one per color), so
 * the drawing can change every frame without React. Worklets.
 */

/** For each face in the order U R F D L B: where it looks, rightwards and downwards along it. */
const FACE_AXES: readonly number[] = [
  0, 1, 0, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, -1, 0, -1, 0, 0, 0, 1, 1, 0, 0, 0, -1, 0, 0, -1, 0, 1,
  0, 0, 0, 0, -1, -1, 0, 0, 0, 0, 1, 0, -1, 0, 0, 0, -1, -1, 0, 0, 0, -1, 0,
];

/** A sticker whose color doesn't matter: drawn gray. */
export const UNKNOWN = 'X';
/** Paths per block: the body, then U R F D L B, then the unknown ones. */
export const BLOCK_PATHS = 8;
/** Half the side of a sticker, and its rounded corner (a piece's side is 1). */
const STICKER_HALF = 0.41;
const STICKER_CORNER = 0.11;
const BODY_HALF = 0.44;
export const BODY_CORNER = 0.085;
/** How far the eye is, in pieces: a gentle perspective. */
const EYE = 13;
/** A piece's side, as a share of the drawing. */
export const PIECE_SIDE = 0.172;
/** How far outside a face a sticker's outline may go and still belong to it. */
const DECIMALS = 100;

function rounded(value: number): number {
  'worklet';
  return Math.round(value * DECIMALS) / DECIMALS;
}

/**
 * The paths on a square of `size`: the far block's, then the near one's. `axes` is where the cube's axes point (`axesOf`). `turning` is the
 * face under way (0 to 5, −1 when none) and `angle` how far it has turned, in
 * radians, clockwise seen from outside. A letter that is neither a face nor
 * `UNKNOWN` leaves only the body.
 */
export function cubePaths(
  facelets: string,
  axes: readonly number[],
  size: number,
  turning: number,
  angle: number,
): string[] {
  'worklet';
  const paths: string[] = new Array(2 * BLOCK_PATHS).fill('');
  const unit = PIECE_SIDE * size;
  const middle = size / 2;
  const moves = turning >= 0;
  const axisX = moves ? FACE_AXES[turning * 9]! : 0;
  const axisY = moves ? FACE_AXES[turning * 9 + 1]! : 0;
  const axisZ = moves ? FACE_AXES[turning * 9 + 2]! : 0;
  // Clockwise seen from outside is a negative turn around the face's axis.
  const cosine = Math.cos(-angle);
  const sine = Math.sin(-angle);

  /** A point of the cube on the screen, after its block's turn. */
  const place = (x: number, y: number, z: number, turned: boolean) => {
    let placedX = x;
    let placedY = y;
    let placedZ = z;
    if (turned) {
      const along = (axisX * x + axisY * y + axisZ * z) * (1 - cosine);
      placedX = x * cosine + (axisY * z - axisZ * y) * sine + axisX * along;
      placedY = y * cosine + (axisZ * x - axisX * z) * sine + axisY * along;
      placedZ = z * cosine + (axisX * y - axisY * x) * sine + axisZ * along;
    }
    return [
      axes[0]! * placedX + axes[3]! * placedY + axes[6]! * placedZ,
      axes[1]! * placedX + axes[4]! * placedY + axes[7]! * placedZ,
      axes[2]! * placedX + axes[5]! * placedY + axes[8]! * placedZ,
    ] as const;
  };

  // The eye is on the turning layer's side of the cut when the cut's plane faces it.
  const cutDepth = axes[2]! * axisX + axes[5]! * axisY + axes[8]! * axisZ;
  const layerIsNear = cutDepth * EYE > 0.5;

  const blocks = moves ? 2 : 1;
  for (let block = 0; block < blocks; block++) {
    const layer = moves && block === 1;
    const first = !moves || layer === layerIsNear ? BLOCK_PATHS : 0;

    for (let face = 0; face < 6; face++) {
      const offset = face * 9;
      const normalX = FACE_AXES[offset]!;
      const normalY = FACE_AXES[offset + 1]!;
      const normalZ = FACE_AXES[offset + 2]!;
      const alignment = normalX * axisX + normalY * axisY + normalZ * axisZ;
      // How far from the middle this side of the block is: the cut is at 0.5.
      const isCut = moves && (layer ? alignment === -1 : alignment === 1);
      const distance = isCut ? (layer ? -0.5 : 0.5) : 1.5;
      const center = place(normalX * distance, normalY * distance, normalZ * distance, layer);
      const tip = place(
        normalX * (distance + 1),
        normalY * (distance + 1),
        normalZ * (distance + 1),
        layer,
      );
      const outX = tip[0] - center[0];
      const outY = tip[1] - center[1];
      const outZ = tip[2] - center[2];
      // In sight when it looks towards the eye, from where it is.
      if (outX * -center[0] + outY * -center[1] + outZ * (EYE - center[2]) <= 0) continue;

      const rightX = FACE_AXES[offset + 3]!;
      const rightY = FACE_AXES[offset + 4]!;
      const rightZ = FACE_AXES[offset + 5]!;
      const downX = FACE_AXES[offset + 6]!;
      const downY = FACE_AXES[offset + 7]!;
      const downZ = FACE_AXES[offset + 8]!;

      for (let cell = 0; cell < 9; cell++) {
        const column = (cell % 3) - 1;
        const row = Math.floor(cell / 3) - 1;
        const centerX = normalX * distance + rightX * column + downX * row;
        const centerY = normalY * distance + rightY * column + downY * row;
        const centerZ = normalZ * distance + rightZ * column + downZ * row;
        // Only the pieces of this block: the layer, or the rest.
        if (moves && !isCut) {
          const inLayer = centerX * axisX + centerY * axisY + centerZ * axisZ > 0.5;
          if (inLayer !== layer) continue;
        }
        const color = isCut ? -1 : 'URFDLBX'.indexOf(facelets[face * 9 + cell]!);
        /** A point of this square on the screen, from its middle. */
        const at = (across: number, along: number) => {
          const point = place(
            centerX + rightX * across + downX * along,
            centerY + rightY * across + downY * along,
            centerZ + rightZ * across + downZ * along,
            layer,
          );
          const depth = EYE / (EYE - point[2]);
          const x = rounded(middle + point[0] * depth * unit);
          return x + ' ' + rounded(middle - point[1] * depth * unit);
        };
        paths[first] += `M${at(-BODY_HALF, -BODY_HALF)}L${at(BODY_HALF, -BODY_HALF)}L${at(
          BODY_HALF,
          BODY_HALF,
        )}L${at(-BODY_HALF, BODY_HALF)}Z`;
        if (color < 0) continue;
        // Corners rounded on the cube itself, so they follow the perspective.
        const half = STICKER_HALF;
        const straight = STICKER_HALF - STICKER_CORNER;
        paths[first + 1 + color] +=
          `M${at(-straight, -half)}L${at(straight, -half)}Q${at(half, -half)} ${at(half, -straight)}` +
          `L${at(half, straight)}Q${at(half, half)} ${at(straight, half)}` +
          `L${at(-straight, half)}Q${at(-half, half)} ${at(-half, straight)}` +
          `L${at(-half, -straight)}Q${at(-half, -half)} ${at(-straight, -half)}Z`;
      }
    }
  }
  return paths;
}

/** How far `face` has turned, in radians, when `share` of a move of `quarters` is done. */
export function turnAngle(quarters: number, share: number): number {
  'worklet';
  return (quarters === 3 ? -1 : quarters) * (Math.PI / 2) * share;
}
