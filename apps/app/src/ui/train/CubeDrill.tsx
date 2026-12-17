import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { StyleSheet } from 'react-native-unistyles';

import { toHands } from '@/core/cube/moves';
import { CROSS, goalOf, type Target } from '@/core/drills/scrambler';
import type { DrillKind } from '@/core/drills/types';
import { formatDuration } from '@/core/format/time';
import { useDevice } from '@/state/device';
import { usePreferences } from '@/state/preferences';

import { Spoken } from '../components/Spoken';
import { Text } from '../components/Text';
import { CubeView } from '../cube/CubeView';
import { fading } from '../fade';
import { ScrambleTokens } from '../timer/ScrambleTokens';
import { useTimerEngine } from '../timer/useTimerEngine';
import { motion } from '../tokens';
import { CubeResult } from './CubeResult';
import { Pill } from './Pill';
import { TrainDigits } from './TrainDigits';
import { useFollower } from './useFollower';
import { paintOf, useHeldCube } from './useHeldCube';
import type { useRun } from './useRun';

/** The cube's largest sizes, and the room left on each side of it, besides the margin. */
const PHONE_CUBE = 312;
const DESK_CUBE = 420;
const SIDE = 15;
/** Above the cube: the turns and what to do, or the number in their place. */
const PHONE_UPPER = 221;
const DESK_UPPER = 240;
const LINE_HEIGHT = 24;
/** A try that goes on for this long may have gone wrong: there's a way to begin it again. */
const LONG_TRY_MS = 10_000;

const PAINT = paintOf(CROSS);

/** A training timed by the connected cube: set up, look, turn, and what came of it. */
export function CubeDrill({
  kind,
  training,
  stage,
  onByHand,
  onEnd,
}: {
  kind: DrillKind;
  training: ReturnType<typeof useRun>;
  stage: boolean;
  /** The cube is gone: from here on the hand times. */
  onByHand: () => void;
  /** After the last result. */
  onEnd: () => void;
}) {
  const { t: translate } = useTranslation();
  const precision = usePreferences((store) => store.precision);
  const hideTime = usePreferences((store) => store.hideRunningTime);
  const connected = useDevice((store) => store.status === 'connected' && store.kind === 'cube');
  const { run, target, outcome } = training;
  const cross = kind === 'cross';
  const zero = formatDuration(0, precision);
  const result = outcome ? formatDuration(outcome.timeMs, precision) : zero;

  const engine = useTimerEngine({
    holdMs: 0,
    precision,
    inspection: false,
    external: 'cube',
    manual: false,
    // Its screen has no touch area: keys and the cube drive it.
    surface: null,
    hideTime,
    warnings: null,
    idleText: result,
    idleMs: outcome?.timeMs ?? 0,
    enabled: true,
    onStart: () => {},
    // A key, or Escape: the try is given up.
    onFinish: ({ byHand }) => byHand && follower.restart(),
    onCancel: () => follower.restart(),
    onDeviceLost: () => {},
  });
  const { cube: timer } = engine;

  const { follower, shown } = useFollower(target, {
    // Looking counts, but for a cross.
    ready: () => timer.say(cross ? 'ready' : 'start'),
    start: () => cross && timer.say('start'),
    done: (of: Target, made) => {
      timer.say('stop', made.timeMs);
      training.finish(of, made);
    },
    lost: () => timer.lost(),
    next: () => {
      if (run.place === null) onEnd();
      else training.dismiss();
    },
  });

  // The cube dropped in the middle: the number stops with it.
  useEffect(() => {
    if (!connected) timer.lost();
    // It only writes shared values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected]);

  const { phase } = shown;
  const isTrying = phase === 'ready' || phase === 'executing';
  const isDone = phase === 'done' && outcome !== null;
  const [longTry, setLongTry] = useState(false);
  if (longTry && !isTrying) setLongTry(false);
  useEffect(() => {
    if (!isTrying) return;
    const timeout = setTimeout(() => setLongTry(true), LONG_TRY_MS);
    return () => clearTimeout(timeout);
  }, [isTrying]);

  // A cross is scrambled as every scramble, and then held with its face at the bottom;
  // any face, when it can be any. Everything else is set up as it is held.
  const goal = shown.target ? goalOf(shown.target) : null;
  const held = cross ? (isTrying && goal?.cross !== 'any' ? CROSS : null) : CROSS;
  const cube = useHeldCube(held, kind === 'f2l' ? 'f2l' : 'all');

  const [height, setHeight] = useState(0);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const size = Math.max(
    0,
    Math.min(stage ? DESK_CUBE : PHONE_CUBE, room.width - 2 * SIDE, room.height),
  );

  const setting = phase === 'setting';
  const settingStyle = useAnimatedStyle(() => ({
    opacity: withTiming(setting ? 1 : 0, { duration: motion.quick, ...fading }),
  }));
  const digitsStyle = useAnimatedStyle(() => ({
    opacity: withTiming(isTrying || isDone ? 1 : 0, { duration: motion.quick, ...fading }),
  }));
  const way = cross ? shown.way : toHands(shown.way, CROSS);
  const wrong = shown.progress.undo;
  // Written as the hands make it, like the rest of the way.
  const undo = wrong === null || cross ? wrong : toHands([wrong], CROSS)[0]!;

  if (!connected) return <CubeLost onByHand={onByHand} />;

  return (
    <View
      style={styles.page(stage)}
      onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
    >
      <Spoken>
        {isDone ? result : setting && undo !== null ? translate('cube.undo', { move: undo }) : ''}
      </Spoken>
      <View style={styles.upper(stage)}>
        <Animated.View style={[styles.tokens(stage), settingStyle]} aria-hidden={!setting}>
          <ScrambleTokens
            scramble={setting || isTrying ? way.join(' ') : null}
            puzzle="333"
            placeholder=""
            followed={{
              active: setting,
              started: shown.started,
              progress: { ...shown.progress, undo },
            }}
          />
        </Animated.View>
        <Animated.View style={[styles.hold, settingStyle]} aria-hidden={!setting}>
          <Text tone="graphite" style={styles.holdText}>
            {translate(
              cross
                ? 'training.holdCross'
                : kind === 'f2lFull'
                  ? 'training.holdWhole'
                  : 'training.holdCase',
            )}
          </Text>
        </Animated.View>
        <Animated.View
          style={[styles.digits(stage), digitsStyle]}
          pointerEvents="none"
          aria-hidden={!isTrying && !isDone}
        >
          <TrainDigits
            text={engine.text}
            initialText={result}
            state={engine.state}
            best={!!outcome?.best}
            hideTime={hideTime}
            stage={stage}
          />
        </Animated.View>
      </View>

      {isDone ? (
        <CubeResult
          kind={kind}
          outcome={outcome}
          last={run.place === null}
          stage={stage}
          height={height}
          onRepeat={() => {
            training.repeat();
            follower.leaveResult();
          }}
        />
      ) : (
        <View
          style={styles.lower}
          onLayout={({ nativeEvent: { layout } }) =>
            setRoom({ width: layout.width, height: layout.height })
          }
        >
          {shown.impossible ? (
            <View style={styles.ask}>
              <Text tone="graphite" style={styles.holdText}>
                {translate('cube.solveFirst')}
              </Text>
              <Pill
                label={translate('cube.alreadySolved')}
                kind="quiet"
                onPress={() => void useDevice.getState().resetCube()}
              />
            </View>
          ) : size > 0 ? (
            <CubeView
              motion={cube}
              size={size}
              paint={held === null ? undefined : PAINT}
              pitch={kind === 'oll' || kind === 'pll' ? 0.62 : undefined}
              label={translate('bluetooth.liveCube')}
            />
          ) : null}
          {longTry ? (
            <View style={styles.restart}>
              <Pill
                label={translate('training.restart')}
                kind="quiet"
                // Looking at a cross, no time is running yet.
                onPress={() => (cross && phase === 'ready' ? follower.restart() : timer.lost())}
              />
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}

/** The cube dropped: what was made stays, and the hand can go on from here. */
function CubeLost({ onByHand }: { onByHand: () => void }) {
  const { t: translate } = useTranslation();
  const connecting = useDevice((store) => store.status === 'connecting');
  return (
    <View style={styles.lost} accessibilityLiveRegion="polite">
      <Text variant="title">{translate('training.lost')}</Text>
      <Text tone="graphite">
        {translate(connecting ? 'bluetooth.connectingCube' : 'training.lostDetail')}
      </Text>
      <View style={styles.lostActions}>
        <Pill
          label={translate('training.connect')}
          kind="primary"
          onPress={() => router.push('/bluetooth')}
        />
        <Pill label={translate('training.goOnByHand')} kind="quiet" onPress={onByHand} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  page: (stage: boolean) => ({
    flex: 1,
    width: '100%',
    maxWidth: stage ? 920 : 720,
    alignSelf: 'center',
    paddingHorizontal: stage ? theme.space.xxl : theme.space.xl,
    paddingBottom: theme.space.lg,
  }),
  upper: (stage: boolean) => ({
    minHeight: stage ? DESK_UPPER : PHONE_UPPER,
    paddingTop: 14,
    paddingBottom: theme.space.lg,
  }),
  tokens: (stage: boolean) => ({
    flexGrow: 1,
    minHeight: stage ? 72 : 108,
    justifyContent: 'flex-start',
  }),
  hold: { minHeight: LINE_HEIGHT, marginTop: theme.space.sm },
  holdText: { textAlign: 'center' },
  digits: (stage: boolean) => ({
    position: 'absolute',
    top: stage ? 24 : 49,
    left: 0,
    right: 0,
    alignItems: 'center',
  }),
  lower: { flex: 1, minHeight: 0, alignItems: 'center' },
  ask: { alignItems: 'center', gap: theme.space.md, paddingTop: theme.space.xxl },
  restart: { position: 'absolute', bottom: 0, alignSelf: 'center' },
  lost: {
    flex: 1,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    justifyContent: 'center',
    gap: theme.space.sm,
    paddingHorizontal: theme.space.xl,
  },
  lostActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.space.sm,
    marginTop: theme.space.lg,
  },
}));
