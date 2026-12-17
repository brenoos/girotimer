import { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { caseFacelets, caseNamed } from '@/core/cube/cases';
import { masked } from '@/core/cube/mask';
import { trueFace } from '@/core/cube/moves';
import { axesOf, RESTING_PITCH, RESTING_YAW, tilted } from '@/core/cube/pose';
import { FACES, type Face } from '@/core/cube/state';
import { BLOCK_PATHS, BODY_CORNER, cubePaths, PIECE_SIDE } from '@/core/cube/view';

import { CaseDiagram } from '../cube/CaseDiagram';
import { FACE_STICKERS } from '../cube/CubeView';
import { cubeFaceColors, puzzleBody, puzzleUnknown } from '../tokens';

const AXES = axesOf(tilted(RESTING_YAW, RESTING_PITCH));
/** With white down, as everything but a cross is trained. */
const FILLS = [
  ...FACES.map((face) => cubeFaceColors[FACE_STICKERS[trueFace(face, 'U')]]),
  puzzleUnknown,
];
const DOWN: Face = 'D';

/** A pair's case as it is before it: drawn once, as a list has dozens. */
function PairDrawing({ name, size }: { name: string; size: number }) {
  const paths = useMemo(() => {
    const item = caseNamed(name);
    if (item === null) return [];
    return cubePaths(masked(caseFacelets(item), 'f2l', DOWN), AXES, size, -1, 0);
  }, [name, size]);
  return (
    <Svg width={size} height={size} strokeLinejoin="round">
      {paths.map((path, index) => {
        if (!path) return null;
        const part = index % BLOCK_PATHS;
        return part === 0 ? (
          <Path
            key={index}
            d={path}
            fill={puzzleBody}
            stroke={puzzleBody}
            strokeWidth={2 * BODY_CORNER * PIECE_SIDE * size}
          />
        ) : (
          <Path key={index} d={path} fill={FILLS[part - 1]} />
        );
      })}
    </Svg>
  );
}

/** How a case looks, beside its name: a pair in volume, the last layer from above. */
export function CasePicture({
  name,
  size,
  pairSize = size,
}: {
  name: string;
  size: number;
  pairSize?: number;
}) {
  return caseNamed(name)?.kind === 'f2l' ? (
    <View aria-hidden>
      <PairDrawing name={name} size={pairSize} />
    </View>
  ) : (
    <CaseDiagram name={name} size={size} label={null} />
  );
}
