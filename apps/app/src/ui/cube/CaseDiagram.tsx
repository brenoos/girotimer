import { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';

import { DIAGRAM_BODY, DIAGRAM_SIDE, diagramOf } from '@/core/replay/diagram';

import { cubeFaceColors, puzzleBody, puzzleUnknown } from '../tokens';
import { FACE_STICKERS } from './CubeView';

/**
 * A case of the last layer seen from above, with white at the bottom: OLL by
 * where the yellow is, PLL by which side each piece goes to. Nothing for other
 * names. `label` takes the place of the case's name, for someone who can't see
 * it; null when it's written beside.
 */
export function CaseDiagram({
  name,
  size,
  label = name,
}: {
  name: string;
  size: number;
  label?: string | null;
}) {
  const cells = useMemo(() => diagramOf(name), [name]);
  if (cells === null) return null;
  return (
    <View
      accessible={label !== null}
      accessibilityRole={label === null ? undefined : 'image'}
      accessibilityLabel={label ?? undefined}
      aria-hidden={label === null ? true : undefined}
    >
      <Svg width={size} height={size} viewBox={`0 0 ${DIAGRAM_SIDE} ${DIAGRAM_SIDE}`}>
        <Rect
          x={DIAGRAM_BODY.x}
          y={DIAGRAM_BODY.y}
          width={DIAGRAM_BODY.side}
          height={DIAGRAM_BODY.side}
          rx={DIAGRAM_BODY.radius}
          fill={puzzleBody}
        />
        {cells.map(({ face, radius, ...box }, index) => (
          <Rect
            key={index}
            {...box}
            rx={radius}
            fill={face === null ? puzzleUnknown : cubeFaceColors[FACE_STICKERS[face]]}
          />
        ))}
      </Svg>
    </View>
  );
}
