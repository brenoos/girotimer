import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, View } from 'react-native';
import {
  GestureDetector,
  useExclusiveGestures,
  usePanGesture,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { StyleSheet } from 'react-native-unistyles';
import { scheduleOnRN } from 'react-native-worklets';

import { barMoment, barPosition, layoutBar } from '@/core/cube/bar';
import type { Stage } from '@/core/cube/types';
import { formatDuration, type Precision } from '@/core/format/time';
import type { Playback } from '@/core/replay/playback';
import { endOf, positionAt, START, type Replay } from '@/core/replay/timeline';
import { trackPosition, trackX } from '@/core/replay/track';

import {
  StageBar,
  STAGE_BAR_LEAD,
  STAGE_BAR_MARK_HEIGHT,
  STAGE_BAR_MARKS_TOP,
} from '../cube/StageBar';
import { isKeyboardNavigating } from '../keyboardNavigation';
import { usePlaybackState } from './usePlayback';

/** As thick as the bar's blocks. */
const TRACK_HEIGHT = STAGE_BAR_MARK_HEIGHT;
/** How far the head's line goes past the bar, above and below. */
const REACH = 6;
const HEAD_WIDTH = 2;
/** A rim of paper, so the line is seen over a block of ink. */
const RIM = 2;
/** Room for a finger. */
const TOUCH_HEIGHT = 44;
const TOUCH_TOP = -(TOUCH_HEIGHT - TRACK_HEIGHT) / 2;

/**
 * Where the replay is, on the solve's own bar (or on a plain track, when it
 * has no steps): drag it, press a point or, on a computer, use the arrows (turn
 * by turn), Home and End. Dragging is sideways only, so the page still scrolls.
 */
export function Scrubber({
  replay,
  playback,
  best,
  precision,
}: {
  replay: Replay;
  playback: Playback;
  best: readonly Stage[];
  precision: Precision;
}) {
  const { t: translate } = useTranslation();
  const [width, setWidth] = useState(0);
  const [ringed, setRinged] = useState(false);
  const slider = useRef<ComponentRef<typeof View>>(null);
  const hasBar = replay.steps.length > 0 && replay.duration > 0;
  const headX = useSharedValue(0);

  useEffect(() => {
    if (width === 0) return;
    // The bar's marks start a little in, after the first stage's hairline.
    const bar = layoutBar(replay.steps, width - STAGE_BAR_LEAD);
    return playback.follow((moment) => {
      const { made } = playback.getState().position;
      headX.set(
        hasBar
          ? STAGE_BAR_LEAD + barPosition(bar, moment)
          : trackX(replay, { moment, made }, width),
      );
    });
  }, [replay, playback, hasBar, width, headX]);
  const headStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: headX.get() - HEAD_WIDTH / 2 - RIM }],
  }));

  const seek = (x: number) => {
    if (width === 0) return;
    playback.goTo(
      hasBar
        ? positionAt(
            replay,
            barMoment(layoutBar(replay.steps, width - STAGE_BAR_LEAD), x - STAGE_BAR_LEAD),
          )
        : trackPosition(replay, x, width),
    );
  };
  const drag = usePanGesture({
    activeOffsetX: [-2, 2],
    failOffsetY: [-12, 12],
    onActivate: (event) => {
      'worklet';
      scheduleOnRN(seek, event.x);
    },
    onUpdate: (event) => {
      'worklet';
      scheduleOnRN(seek, event.x);
    },
  });
  const press = useTapGesture({
    onActivate: (event) => {
      'worklet';
      scheduleOnRN(seek, event.x);
    },
  });
  const gesture = useExclusiveGestures(drag, press);

  // Captured on the control itself: the gestures take Enter and Space for a
  // press in the middle of it. Here they play.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = slider.current as unknown as HTMLElement | null;
    if (!node) return;
    const down = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      switch (event.key) {
        case 'ArrowRight':
        case 'ArrowUp':
          playback.step(1);
          break;
        case 'ArrowLeft':
        case 'ArrowDown':
          playback.step(-1);
          break;
        case 'Home':
          playback.goTo(START);
          break;
        case 'End':
          playback.goTo(endOf(replay));
          break;
        case ' ':
        case 'Enter':
          if (event.repeat) break;
          if (playback.getState().playing) playback.pause();
          else playback.play();
          break;
        default:
          return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    node.addEventListener('keydown', down, { capture: true });
    return () => node.removeEventListener('keydown', down, { capture: true });
  }, [replay, playback]);

  // While it plays the value is told with each turn, not with each frame.
  const made = usePlaybackState(playback, (state) => state.position.made);
  const moment = usePlaybackState(playback, (state) => state.position.moment);
  const count = replay.moves.length;

  return (
    <View style={styles.frame}>
      {hasBar ? (
        <StageBar steps={replay.steps} best={best} precision={precision} labels="stacked" />
      ) : (
        <View style={styles.track} />
      )}
      {ringed ? <View style={styles.ring(hasBar)} pointerEvents="none" /> : null}
      <GestureDetector gesture={gesture}>
        <View
          ref={slider}
          collapsable={false}
          accessible
          tabIndex={0}
          accessibilityRole="adjustable"
          accessibilityLabel={translate('replay.position')}
          aria-valuemin={0}
          aria-valuemax={count}
          aria-valuenow={made}
          aria-valuetext={translate('replay.positionText', {
            total: formatDuration(replay.duration, precision),
            time: formatDuration(moment, precision),
          })}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(event) =>
            playback.step(event.nativeEvent.actionName === 'decrement' ? -1 : 1)
          }
          onFocus={() => setRinged(isKeyboardNavigating())}
          onBlur={() => setRinged(false)}
          onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
          style={styles.touch(hasBar ? STAGE_BAR_MARKS_TOP : 0)}
        >
          <Animated.View style={[styles.head, headStyle]} pointerEvents="none">
            <View style={styles.line} />
          </Animated.View>
        </View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  frame: { marginTop: theme.space.xl },
  // Around the whole bar: the labels over it (or, on a plain track, the head) and the totals below.
  ring: (hasBar: boolean) => ({
    position: 'absolute',
    top: hasBar ? -6 : -REACH - RIM - 6,
    right: -10,
    bottom: -4,
    left: -10,
    borderWidth: 2,
    borderRadius: theme.radius.md,
    borderColor: theme.colors.ink,
  }),
  track: {
    height: TRACK_HEIGHT,
    marginBottom: theme.space.md,
    borderRadius: TRACK_HEIGHT / 2,
    backgroundColor: theme.colors.markQuiet,
  },
  touch: (marksTop: number) => ({
    position: 'absolute',
    top: marksTop + TOUCH_TOP,
    left: 0,
    right: 0,
    height: TOUCH_HEIGHT,
    // Important: the gesture sets its own, "none", on the element.
    _web: { cursor: 'pointer', outlineStyle: 'none', touchAction: 'pan-y !important' },
  }),
  head: {
    position: 'absolute',
    left: 0,
    top: -TOUCH_TOP - REACH - RIM,
    width: HEAD_WIDTH + 2 * RIM,
    height: TRACK_HEIGHT + 2 * (REACH + RIM),
    padding: RIM,
    borderRadius: HEAD_WIDTH / 2 + RIM,
    backgroundColor: theme.colors.paper,
  },
  line: { flex: 1, borderRadius: HEAD_WIDTH / 2, backgroundColor: theme.colors.ink },
}));
