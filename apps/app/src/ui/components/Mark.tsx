import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { withUnistyles } from 'react-native-unistyles';

import {
  COVERED_STICKERS,
  FREE_STICKERS,
  HANDS_PATH,
  MARK_SIZE,
  STICKER_RADIUS,
  STICKER_SIDE,
} from '@/core/brand/mark';

export type HandsTone = 'brand' | 'ink' | 'graphite' | 'quiet' | 'bluetooth';

// Colors reach the SVG through `color`, as in Icon. White's `line` is ink on
// light paper, so the hands never disappear.
const FaceSvg = withUnistyles(Svg, (theme) => ({ color: theme.colors.markQuiet }));
const handsSvg = {
  /** The mark's own blue, whatever the session's color: the mark is Giro's, not the session's. */
  brand: withUnistyles(Svg, (theme) => ({ color: theme.stickers.blue.fill })),
  ink: withUnistyles(Svg, (theme) => ({ color: theme.colors.ink })),
  graphite: withUnistyles(Svg, (theme) => ({ color: theme.colors.graphite })),
  /** The stickers' own color: the hands as one more piece of the face. */
  quiet: withUnistyles(Svg, (theme) => ({ color: theme.colors.markQuiet })),
  bluetooth: withUnistyles(Svg, (theme) => ({ color: theme.colors.bluetooth })),
};

const viewBox = `0 0 ${MARK_SIZE} ${MARK_SIZE}`;

/** The stickers. `whole` also draws the two the hands cover at rest, for hands that turn. */
export function MarkFace({ size, whole = false }: { size: number; whole?: boolean }) {
  const corners = whole ? [...FREE_STICKERS, ...COVERED_STICKERS] : FREE_STICKERS;
  return (
    <FaceSvg width={size} height={size} viewBox={viewBox} aria-hidden>
      {corners.map(([x, y]) => (
        <Rect
          key={`${x},${y}`}
          x={x}
          y={y}
          width={STICKER_SIDE}
          height={STICKER_SIDE}
          rx={STICKER_RADIUS}
          fill="currentColor"
        />
      ))}
    </FaceSvg>
  );
}

/** The hands, at 3:00. They turn around the middle of their square. */
export function MarkHands({ size, tone = 'brand' }: { size: number; tone?: HandsTone }) {
  const HandsSvg = handsSvg[tone];
  return (
    <HandsSvg width={size} height={size} viewBox={viewBox} aria-hidden>
      <Path d={HANDS_PATH} fill="currentColor" />
    </HandsSvg>
  );
}

/** Giro's mark, with the hands in its own blue. */
export function Mark({
  size,
  tone = 'brand',
  turn = 0,
}: {
  size: number;
  tone?: HandsTone;
  /** Quarter turns from 3:00. */
  turn?: number;
}) {
  return (
    <View style={{ width: size, height: size }} aria-hidden>
      <MarkFace size={size} whole={turn !== 0} />
      <View style={{ position: 'absolute', transform: [{ rotate: `${turn * 90}deg` }] }}>
        <MarkHands size={size} tone={tone} />
      </View>
    </View>
  );
}
