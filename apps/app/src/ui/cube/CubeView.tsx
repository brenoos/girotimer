import { useMemo } from 'react';
import { View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedProps,
  useDerivedValue,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { StyleSheet } from 'react-native-unistyles';

import { axesOf, composed, RESTING_PITCH, RESTING_YAW, tilted, type Pose } from '@/core/cube/pose';
import { FACES, type Face } from '@/core/cube/state';
import { BLOCK_PATHS, BODY_CORNER, cubePaths, PIECE_SIDE, turnAngle } from '@/core/cube/view';

import { cubeFaceColors, puzzleBody, puzzleUnknown, type StickerColor } from '../tokens';
import type { CubeMotion } from './useCubeMotion';

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** The color of each face, white up and green in front. */
export const FACE_STICKERS: Record<Face, StickerColor> = {
  U: 'white',
  R: 'red',
  F: 'green',
  D: 'yellow',
  L: 'orange',
  B: 'blue',
};
/** What each letter is painted with. */
export type CubePaint = Record<Face, Face>;

/** Radians per point dragged. */
const DRAG = 0.012;
/** Past this the cube would be upside down under the finger. */
const MAXIMUM_PITCH = 1.4;

/**
 * The cube in volume, with three faces in sight. Dragging turns it; a cube
 * with a gyroscope turns it too (`orientation`, from how it was when aligned).
 * Everything runs on the UI thread. `label` says what it is; without one it
 * is decoration.
 */
export function CubeView({
  motion,
  size,
  label,
  draggable = true,
  scrolls = false,
  orientation,
  yaw = RESTING_YAW,
  pitch = RESTING_PITCH,
  paint,
}: {
  motion: CubeMotion;
  size: number;
  label?: string;
  draggable?: boolean;
  /** On a page that scrolls: only dragging sideways starts to turn it. */
  scrolls?: boolean;
  orientation?: SharedValue<Pose | null>;
  yaw?: number;
  pitch?: number;
  /** Other colors for the letters: a cube named as it is held (see `toHands`). */
  paint?: CubePaint;
}) {
  const { scene, progress } = motion;
  const draggedYaw = useSharedValue(0);
  const draggedPitch = useSharedValue(0);
  const from = useSharedValue<readonly [number, number]>([0, 0]);

  const paths = useDerivedValue(() => {
    const { facelets, face, quarters, index } = scene.get();
    const share = Math.min(1, Math.max(0, progress.get() - index));
    const held = tilted(
      yaw + draggedYaw.get(),
      Math.max(-MAXIMUM_PITCH, Math.min(MAXIMUM_PITCH, pitch + draggedPitch.get())),
    );
    const turn = orientation?.get() ?? null;
    const axes = axesOf(turn === null ? held : composed(held, turn));
    return cubePaths(facelets, axes, size, face, turnAngle(quarters, share));
  });

  const gesture = usePanGesture({
    enabled: draggable,
    minDistance: scrolls ? undefined : 4,
    activeOffsetX: scrolls ? [-6, 6] : undefined,
    failOffsetY: scrolls ? [-12, 12] : undefined,
    onActivate: () => {
      'worklet';
      from.set([draggedYaw.get(), draggedPitch.get()]);
    },
    onUpdate: (event) => {
      'worklet';
      draggedYaw.set(from.get()[0] + event.translationX * DRAG);
      const wanted = pitch + from.get()[1] + event.translationY * DRAG;
      draggedPitch.set(Math.max(-MAXIMUM_PITCH, Math.min(MAXIMUM_PITCH, wanted)) - pitch);
    },
  });

  const fills = useMemo(
    () => [
      ...FACES.map((face) => cubeFaceColors[FACE_STICKERS[paint?.[face] ?? face]]),
      puzzleUnknown,
    ],
    [paint],
  );

  return (
    <GestureDetector gesture={gesture}>
      <View
        collapsable={false}
        style={styles.frame(draggable, scrolls)}
        accessibilityRole={label ? 'image' : undefined}
        accessibilityLabel={label}
        aria-hidden={label ? undefined : true}
      >
        <Svg width={size} height={size} strokeLinejoin="round">
          {[0, 1].map((block) => (
            <Block
              key={block}
              paths={paths}
              first={block * BLOCK_PATHS}
              fills={fills}
              size={size}
            />
          ))}
        </Svg>
      </View>
    </GestureDetector>
  );
}

/** One block's body and stickers. */
function Block({
  paths,
  first,
  fills,
  size,
}: {
  paths: SharedValue<string[]>;
  first: number;
  fills: readonly string[];
  size: number;
}) {
  const unit = PIECE_SIDE * size;
  return (
    <>
      <Shape paths={paths} index={first} fill={puzzleBody} width={2 * BODY_CORNER * unit} />
      {fills.map((fill, index) => (
        <Shape key={index} paths={paths} index={first + 1 + index} fill={fill} />
      ))}
    </>
  );
}

function Shape({
  paths,
  index,
  fill,
  width,
}: {
  paths: SharedValue<string[]>;
  index: number;
  fill: string;
  width?: number;
}) {
  // Android refuses an empty path.
  const animatedProps = useAnimatedProps(() => ({ d: paths.get()[index] || 'M0 0' }));
  return (
    <AnimatedPath
      animatedProps={animatedProps}
      fill={fill}
      stroke={width === undefined ? 'none' : fill}
      strokeWidth={width}
    />
  );
}

const styles = StyleSheet.create(() => ({
  frame: (draggable: boolean, scrolls: boolean) => ({
    _web: {
      cursor: draggable ? 'grab' : 'auto',
      // Important: the gesture sets its own, "none", on the element.
      touchAction: !draggable ? 'auto' : scrolls ? 'pan-y !important' : 'none',
    },
  }),
}));
