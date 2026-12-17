import { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { scrambleImage, type PuzzleId } from '@/core/scramble';
import { insetPolygon, parsePuzzleSvg } from '@/core/scramble/image';
import { BODY_REACH, puzzlePieces, type PuzzlePieces } from '@/core/scramble/pieces';

import { cubeFaceColors, puzzleBody, puzzleColors, type StickerColor } from '../tokens';

/** Each sticker keeps this share of its cell; the rest is the gap between pieces. */
const STICKER_SIZE = 0.84;

/** A puzzle color as the app draws it, from csTimer's name or hex. */
export function puzzleFill(color: string): string {
  return cubeFaceColors[color as StickerColor] ?? puzzleColors[color] ?? color;
}

/** The scrambled puzzle, ready to draw; null when the scramble can't be drawn. */
export function piecesOf(scramble: string, puzzle: PuzzleId): PuzzlePieces | null {
  try {
    const parsed = parsePuzzleSvg(scrambleImage(scramble, puzzle));
    if (!parsed) return null;
    const shapes = parsed.shapes.map((shape) =>
      shape.kind === 'polygon'
        ? { ...shape, points: insetPolygon(shape.points, STICKER_SIZE) }
        : shape,
    );
    return puzzlePieces({ ...parsed, shapes }, puzzle);
  } catch {
    return null;
  }
}

/**
 * The scrambled puzzle laid flat: a dark body and rounded stickers in vivid
 * puzzle colors, the same on both themes. No frame around it.
 */
export function CubePreview({
  scramble,
  puzzle,
  width = 176,
}: {
  scramble: string | null;
  puzzle: PuzzleId;
  width?: number;
}) {
  const pieces = useMemo(() => (scramble ? piecesOf(scramble, puzzle) : null), [scramble, puzzle]);
  if (!pieces) return <View style={{ width, height: width * 0.75 }} aria-hidden />;

  const { box, body, stickers } = pieces;
  return (
    <View aria-hidden>
      <Svg
        width={width}
        height={(width * box.height) / box.width}
        viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}
        strokeLinejoin="round"
      >
        {body.map((path, index) => (
          <Path
            key={index}
            d={path}
            fill={puzzleBody}
            stroke={puzzleBody}
            strokeWidth={2 * BODY_REACH}
          />
        ))}
        {stickers.map(({ d, color, corner }, index) => (
          <Path
            key={index}
            d={d}
            fill={puzzleFill(color)}
            stroke={puzzleFill(color)}
            strokeWidth={2 * corner}
          />
        ))}
      </Svg>
    </View>
  );
}
