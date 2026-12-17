import type { Ref } from 'react';
import Svg, { Path, Rect, Text } from 'react-native-svg';

import { CARD_HEIGHT, CARD_WIDTH, type CardShape } from '@/core/share/card';

import { fonts } from '../tokens';

/**
 * The share card on screen. On native its image is taken from another of
 * these (see cardImage), so the drawing needs nothing around it.
 */
export function CardDrawing({
  shapes,
  width,
  label,
  ref,
}: {
  shapes: readonly CardShape[];
  width: number;
  /** What the card says, for screen readers. */
  label: string;
  ref?: Ref<Svg>;
}) {
  return (
    <Svg
      ref={ref}
      width={width}
      height={(width * CARD_HEIGHT) / CARD_WIDTH}
      viewBox={`0 0 ${CARD_WIDTH} ${CARD_HEIGHT}`}
      accessibilityRole="image"
      accessibilityLabel={label}
    >
      {shapes.map((shape, index) => {
        if (shape.kind === 'rect') {
          return (
            <Rect
              key={index}
              x={shape.x}
              y={shape.y}
              width={shape.width}
              height={shape.height}
              rx={shape.radius}
              fill={shape.fill}
            />
          );
        }
        if (shape.kind === 'path') {
          const [x, y, scale] = shape.place;
          return (
            <Path
              key={index}
              d={shape.d}
              fill={shape.fill ?? 'none'}
              stroke={shape.stroke ?? 'none'}
              strokeWidth={shape.strokeWidth}
              strokeLinejoin="round"
              strokeLinecap="round"
              transform={`translate(${x} ${y}) scale(${scale})`}
            />
          );
        }
        return (
          <Text
            key={index}
            x={shape.x}
            y={shape.y}
            fill={shape.fill}
            fontFamily={fonts[shape.weight]}
            fontSize={shape.size}
            letterSpacing={shape.letterSpacing}
            textAnchor={shape.anchor}
          >
            {shape.text}
          </Text>
        );
      })}
    </Svg>
  );
}
