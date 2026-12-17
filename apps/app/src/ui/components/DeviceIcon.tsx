import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { StyleSheet, withUnistyles } from 'react-native-unistyles';

export type Device = 'cube' | 'timer';

const CUBE_FACES = [
  'M11.5 1.9 18.6 5.9 11.5 9.9 4.4 5.9Z',
  'M3.5 7.7 10.4 11.6V20.4L3.5 16.5Z',
  'M19.5 7.7 12.6 11.6V20.4L19.5 16.5Z',
];
const CUBE_LINES = [
  'M11.5 2.7 19.2 7V15.8L11.5 20.2 3.8 15.8V7Z',
  'M3.8 7 11.5 11.4 19.2 7',
  'M11.5 11.4V20.2',
];
const TIMER_LINES = [
  'M4 13a7.5 7.5 0 1 0 15 0a7.5 7.5 0 1 0-15 0',
  'M11.5 5.5V3',
  'M9 2.5H14',
  'M11.5 13V9',
];
/** Bluetooth's rune: whole when there is no device yet, small in the corner of one. */
const RUNE = 'M7 7.5 17 16.5 12 21V3L17 7.5 7 16.5';
const SMALL_RUNE = 'M16.9 15.5 22.3 20.5 19.6 23V13L22.3 15.5 16.9 20.5';
/** The paper left around the small rune, so it doesn't blur with the device. */
const CLEARANCE = 6.2;

// The theme's colors reach the shapes through `color`, as in Icon. Layers one
// over the other, because each has its own.
const layers = {
  connected: withUnistyles(Svg, (theme) => ({ color: theme.colors.bluetooth })),
  away: withUnistyles(Svg, (theme) => ({ color: theme.colors.graphite })),
  paper: withUnistyles(Svg, (theme) => ({ color: theme.colors.paper })),
  danger: withUnistyles(Svg, (theme) => ({ color: theme.colors.danger })),
};
const stroke = {
  stroke: 'currentColor',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  fill: 'none',
} as const;

/**
 * What is connected by Bluetooth: the device with a small rune in the corner,
 * in Bluetooth's blue when connected (in the lists of the Bluetooth screen, gray:
 * what one would be). With no device, the rune alone, which is how a device that
 * isn't connected shows everywhere else. `low` marks a battery about to end.
 */
export function DeviceIcon({
  device,
  connected,
  low = false,
  size = 22,
}: {
  device: Device | null;
  connected: boolean;
  low?: boolean;
  size?: number;
}) {
  const Tone = connected ? layers.connected : layers.away;
  const box = { width: size, height: size, viewBox: '0 0 24 24' };
  const solid = device === 'cube' && connected;
  const lines = device === null ? [RUNE] : device === 'timer' ? TIMER_LINES : CUBE_LINES;
  return (
    <View style={styles.frame(size)} aria-hidden>
      <Tone {...box}>
        {(solid ? CUBE_FACES : lines).map((path) => (
          <Path
            key={path}
            d={path}
            {...stroke}
            fill={solid ? 'currentColor' : 'none'}
            strokeWidth={solid ? 1.2 : 1.7}
          />
        ))}
      </Tone>
      {device === null ? null : (
        <>
          <View style={styles.layer}>
            <layers.paper {...box}>
              <Path d={SMALL_RUNE} {...stroke} strokeWidth={CLEARANCE} />
              {low ? (
                <Rect x={16} y={-1.5} width={8.5} height={8.5} rx={3} fill="currentColor" />
              ) : null}
            </layers.paper>
          </View>
          <View style={styles.layer}>
            <Tone {...box}>
              <Path d={SMALL_RUNE} {...stroke} strokeWidth={1.5} />
            </Tone>
          </View>
          {low ? (
            <View style={styles.layer}>
              <layers.danger {...box}>
                <Rect x={17} y={-0.5} width={6.5} height={6.5} rx={2} fill="currentColor" />
              </layers.danger>
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create(() => ({
  frame: (size: number) => ({ width: size, height: size }),
  layer: { position: 'absolute', top: 0, left: 0, _web: { overflow: 'visible' } },
}));
