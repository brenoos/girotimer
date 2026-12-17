import { caseFacelets, caseNamed } from '../cube/cases';
import { trueFace } from '../cube/moves';
import { FACES, type Face } from '../cube/state';

/** A rectangle of a case's drawing, on a square of 100. */
export type DiagramCell = {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  /** The face whose color it has, white up and green in front; null when it doesn't matter. */
  face: Face | null;
};

export const DIAGRAM_SIDE = 100;
export const DIAGRAM_BODY = { x: 12, y: 12, side: 76, radius: 7 };
const FIRST = 14.5;
const STEP = 24.3;
const STICKER = 22.4;
const STRIP_FIRST = 16;
const STRIP_LENGTH = 19.4;
const STRIP_WIDTH = 6;
const NEAR = 2.5;
const FAR = DIAGRAM_SIDE - NEAR - STRIP_WIDTH;

const start = (face: Face) => FACES.indexOf(face) * 9;

/**
 * A case of the last layer seen from above, with white at the bottom: the face
 * and, around it, the sides of its pieces. An OLL only asks where the last
 * color is; a PLL, which side each piece goes to. Null for what isn't one.
 */
export function diagramOf(name: string): DiagramCell[] | null {
  const item = caseNamed(name);
  if (item === null || item.kind === 'f2l') return null;
  const facelets = caseFacelets(item);
  const orientation = item.kind === 'oll';
  const faceAt = (index: number): Face | null => {
    const letter = facelets[index] as Face;
    return orientation && letter !== 'U' ? null : trueFace(letter, 'U');
  };

  const cells: DiagramCell[] = [];
  for (let index = 0; index < 9; index++) {
    cells.push({
      x: FIRST + (index % 3) * STEP,
      y: FIRST + Math.floor(index / 3) * STEP,
      width: STICKER,
      height: STICKER,
      radius: 4,
      face: faceAt(start('U') + index),
    });
  }
  for (let index = 0; index < 3; index++) {
    const along = STRIP_FIRST + index * STEP;
    const lying = { width: STRIP_LENGTH, height: STRIP_WIDTH, radius: 3 };
    const standing = { width: STRIP_WIDTH, height: STRIP_LENGTH, radius: 3 };
    const strips: DiagramCell[] = [
      { x: along, y: FAR, ...lying, face: faceAt(start('F') + index) },
      { x: along, y: NEAR, ...lying, face: faceAt(start('B') + 2 - index) },
      { x: NEAR, y: along, ...standing, face: faceAt(start('L') + index) },
      { x: FAR, y: along, ...standing, face: faceAt(start('R') + 2 - index) },
    ];
    // Around an OLL only the stickers of the last color are drawn.
    cells.push(...strips.filter(({ face }) => face !== null));
  }
  return cells;
}
