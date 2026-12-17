import { useMemo, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { StyleSheet } from 'react-native-unistyles';

import { toHands } from '@/core/cube/moves';
import { figuresOf } from '@/core/drills/plan';
import { CROSS } from '@/core/drills/scrambler';
import type { DrillKind } from '@/core/drills/types';
import { formatAverage, formatDuration, formatMean } from '@/core/format/time';
import { useDevice } from '@/state/device';
import { useFocusMode } from '@/state/focus';
import { usePreferences } from '@/state/preferences';
import { useZen } from '@/state/zen';

import { Keycap } from '../components/Keycap';
import { Text } from '../components/Text';
import { labeled } from '../labeled';
import { CubeView } from '../cube/CubeView';
import { away, fading } from '../fade';
import { hasKeyboard } from '../keyboard';
import { ScrambleTokens } from '../timer/ScrambleTokens';
import { useSolveShortcuts } from '../timer/solveShortcuts';
import { TimerMark } from '../timer/TimerMark';
import { useTimerEngine } from '../timer/useTimerEngine';
import { useZenKeys } from '../timer/useZenKeys';
import { motion, type } from '../tokens';
import { CasePicture } from './CasePicture';
import { Pill } from './Pill';
import { ShortestCross, useShortest } from './ShortestCross';
import { TrainDigits } from './TrainDigits';
import { useShownCube } from './useHeldCube';
import type { Outcome, useRun } from './useRun';

const ACTIONS_HEIGHT = 44;
const SHORT_WINDOW = 640;
const PHONE_PREVIEW = 150;
/** On the narrowest phones, so what is beside it fits. */
const NARROW_PREVIEW = 112;
const NARROW_WINDOW = 360;
const DESK_PREVIEW = 196;
/** Under the actions, the case that was; with less room it goes to the bottom. */
const ABOUT_HEIGHT = 74;

/**
 * A training with any cube: the app gives the scramble, and the time is made by hand,
 * with a key or with a smart timer. What the case was only shows with the time; by
 * then the scramble is already the next one's.
 */
export function HandDrill({
  kind,
  training,
  stage,
  onEnd,
}: {
  kind: DrillKind;
  training: ReturnType<typeof useRun>;
  stage: boolean;
  /** After the last result. */
  onEnd: () => void;
}) {
  const { t: translate } = useTranslation();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const previewSize = stage
    ? DESK_PREVIEW
    : windowWidth < NARROW_WINDOW
      ? NARROW_PREVIEW
      : PHONE_PREVIEW;
  const precision = usePreferences((store) => store.precision);
  const holdMs = usePreferences((store) => store.holdMs);
  const hideTime = usePreferences((store) => store.hideRunningTime);
  const timing = useFocusMode((store) => store.active);
  const timer = useDevice((store) => store.status === 'connected' && store.kind === 'timer');
  const zen = useZen((store) => store.active) && stage;
  const { run, target, outcome } = training;
  const cross = kind === 'cross';
  const ended = run.place === null;
  const text = formatDuration(outcome?.timeMs ?? 0, precision);

  const engine = useTimerEngine({
    holdMs,
    precision,
    inspection: false,
    external: timer ? 'timer' : null,
    manual: false,
    surface: 'drill',
    hideTime,
    warnings: null,
    idleText: text,
    idleMs: outcome?.timeMs ?? 0,
    enabled: target !== null,
    onStart: () => {},
    onCancel: () => {},
    onDeviceLost: () => {},
    onFinish: ({ ms }) => {
      if (target)
        training.finish(target, { timeMs: Math.round(ms), recognitionMs: null, turns: null });
    },
  });

  const shownResult = run.results.some(({ key }) => key === outcome?.key) ? outcome : null;
  useSolveShortcuts(shownResult !== null && !timing, {
    plusTwo: () => {},
    dnf: () => {},
    remove: zen ? undefined : training.remove,
  });

  const { state } = engine;
  const restStyle = useAnimatedStyle(() => {
    const { phase } = state.get();
    const hidden = phase !== 'idle' && phase !== 'stopping';
    return { opacity: withTiming(hidden ? 0 : 1, { duration: motion.base, ...fading }) };
  });
  const detailStyle = useAnimatedStyle(() => {
    const { phase } = state.get();
    const hidden = zen || (phase !== 'idle' && phase !== 'stopping');
    return { opacity: withTiming(hidden ? 0 : 1, { duration: motion.base, ...fading }) };
  });
  const detail = {
    pointerEvents: zen || timing ? 'none' : 'box-none',
    accessibilityElementsHidden: zen,
    importantForAccessibility: zen ? 'no-hide-descendants' : 'auto',
  } as const;

  const held = cross ? null : CROSS;
  const preview = useShownCube(target?.facelets ?? null, held, kind === 'f2l' ? 'f2l' : 'all');
  const scramble = useMemo(() => {
    if (!target) return null;
    return (cross ? target.scramble : toHands(target.scramble, CROSS)).join(' ');
  }, [target, cross]);

  const figures = figuresOf(run);
  const [middle, setMiddle] = useState(0);
  const lineHeight = (stage ? type.timerDesk : type.timer).lineHeight;
  const below = (lineHeight + ACTIONS_HEIGHT) / 2 + 6;
  const roomBelow = middle / 2 - below >= ABOUT_HEIGHT;
  const about = shownResult ? <About kind={kind} outcome={shownResult} roomy={roomBelow} /> : null;

  return (
    <View style={styles.page(stage)}>
      {stage ? <ZenKeys /> : null}
      <Animated.View style={[styles.tokens(stage, windowHeight < SHORT_WINDOW), restStyle]}>
        {ended ? (
          <View style={styles.ended}>
            <Pill label={translate('training.seeSummary')} kind="primary" onPress={onEnd} />
          </View>
        ) : (
          <ScrambleTokens
            scramble={scramble}
            puzzle="333"
            placeholder={translate('timer.generating')}
          />
        )}
      </Animated.View>

      <View style={styles.middle} onLayout={(event) => setMiddle(event.nativeEvent.layout.height)}>
        <GestureDetector gesture={engine.gesture}>
          <View style={styles.touchArea} accessibilityHint={translate('timer.holdToStart')}>
            <TrainDigits
              text={engine.text}
              initialText={text}
              state={state}
              best={!!shownResult?.best}
              hideTime={hideTime}
              stage={stage}
            />
            <View style={styles.belowDigits}>
              {zen ? null : <TimerMark state={state} holdMs={timer ? 0 : holdMs} />}
              <Animated.View style={[styles.away(zen), detailStyle]} {...detail}>
                {outcome || ended ? null : (
                  <Text variant="caption" tone="graphite" style={styles.hint}>
                    {timer ? (
                      translate('timer.handsOnTimer')
                    ) : hasKeyboard ? (
                      <Trans i18nKey="timer.holdSpaceToStart" components={{ key: <Keycap /> }} />
                    ) : (
                      translate('timer.holdToStart')
                    )}
                  </Text>
                )}
              </Animated.View>
            </View>
          </View>
        </GestureDetector>

        {shownResult ? (
          // Above the touch area, so tapping an action never starts the timer.
          <Animated.View style={[styles.actions(stage, zen), detailStyle]} {...detail}>
            <View style={styles.actionsRow}>
              <Pill label={translate('training.repeat')} kind="small" onPress={training.repeat} />
              <Pill label={translate('training.delete')} kind="danger" onPress={training.remove} />
            </View>
            {roomBelow ? <View style={styles.about}>{about}</View> : null}
          </Animated.View>
        ) : null}
      </View>

      <Animated.View style={[styles.footer(stage, zen), detailStyle]} {...detail}>
        {about && !roomBelow ? (
          about
        ) : (
          <View style={styles.figures(stage)}>
            <Figure
              label={translate('training.mean')}
              value={figures ? formatMean(figures.mean, run.results.length, precision) : '–'}
              stage={stage}
            />
            <Figure
              label={translate('training.bestUntilNow')}
              value={figures ? formatDuration(figures.best, precision) : '–'}
              best
              stage={stage}
            />
          </View>
        )}
        <View style={{ width: previewSize, height: previewSize }}>
          {target ? (
            <CubeView
              motion={preview.motion}
              paint={preview.paint}
              size={previewSize}
              pitch={cross ? undefined : 0.62}
              label={translate('training.previewLabel')}
            />
          ) : null}
        </View>
      </Animated.View>
    </View>
  );
}

/** Only the desk has zen mode here. Inside, so its keys come before the timer's own. */
function ZenKeys() {
  useZenKeys();
  return null;
}

/** What the time was of: the case, or how the cross could have been made. */
function About({ kind, outcome, roomy }: { kind: DrillKind; outcome: Outcome; roomy: boolean }) {
  return kind === 'cross' ? (
    <AboutCross key={outcome.key} outcome={outcome} roomy={roomy} />
  ) : (
    <AboutCase outcome={outcome} />
  );
}

function AboutCase({ outcome }: { outcome: Outcome }) {
  const { t: translate } = useTranslation();
  const precision = usePreferences((store) => store.precision);
  const { case: name, mean } = outcome;
  return (
    <View style={styles.aboutRow}>
      {name ? <CasePicture name={name} size={48} pairSize={56} /> : null}
      <View style={styles.aboutText}>
        {name ? <Text variant="bodyStrong">{name}</Text> : null}
        <Text variant="caption" tone="graphite" tabular>
          {mean === null
            ? translate('training.firstTime')
            : translate('training.yourMean', { mean: formatAverage(mean, precision) })}
        </Text>
      </View>
    </View>
  );
}

function AboutCross({ outcome, roomy }: { outcome: Outcome; roomy: boolean }) {
  const { t: translate } = useTranslation();
  const moves = useShortest(outcome);
  const [showing, setShowing] = useState(0);
  return (
    <View style={styles.aboutRow}>
      {roomy ? <ShortestCross outcome={outcome} moves={moves} showing={showing} size={72} /> : null}
      <View style={styles.aboutCross}>
        <Text variant="bodyStrong">{moves.join('  ')}</Text>
        <Text variant="caption" tone="graphite">
          {translate('training.shortestWay', { count: moves.length })}
        </Text>
      </View>
      {roomy ? (
        <Pill
          label={translate('training.see')}
          kind="small"
          onPress={() => setShowing(showing + 1)}
        />
      ) : null}
    </View>
  );
}

function Figure({
  label,
  value,
  best = false,
  stage,
}: {
  label: string;
  value: string;
  best?: boolean;
  stage: boolean;
}) {
  return (
    <View
      style={styles.figure(stage)}
      accessible
      {...labeled}
      accessibilityLabel={`${label} ${value}`}
    >
      <Text variant="caption" tone="graphite" style={styles.figureLabel(stage)}>
        {label}
      </Text>
      <Text
        tabular
        numberOfLines={1}
        tone={value === '–' ? 'graphite' : best ? 'good' : 'ink'}
        style={styles.figureValue(stage, value.length > 6)}
      >
        {value}
      </Text>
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
    paddingBottom: stage ? theme.space.xl : theme.space.md,
  }),
  // Four rows of turns, so the number stays where it is from one scramble to the next.
  tokens: (stage: boolean, short: boolean) => ({
    minHeight: stage ? 122 : short ? 122 : 158,
    paddingTop: 14,
  }),
  ended: { alignItems: 'center', minHeight: 72, justifyContent: 'center' },
  middle: { flex: 1, minHeight: 0 },
  touchArea: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: theme.space.md },
  belowDigits: { height: ACTIONS_HEIGHT, justifyContent: 'center', alignSelf: 'stretch' },
  away: (zen: boolean) => ({ _web: away(zen) }),
  hint: { textAlign: 'center' },
  // In line with what is under the number.
  actions: (stage: boolean, zen: boolean) => ({
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    marginTop:
      ((stage ? theme.type.timerDesk.lineHeight : theme.type.timer.lineHeight) - ACTIONS_HEIGHT) /
        2 +
      theme.space.md / 2,
    alignItems: 'center',
    _web: away(zen),
  }),
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.space.sm,
    height: ACTIONS_HEIGHT,
  },
  about: { marginTop: 18, maxWidth: '100%' },
  aboutRow: { flexDirection: 'row', alignItems: 'center', gap: theme.space.md, flexShrink: 1 },
  aboutText: { flexShrink: 1 },
  aboutCross: { flexShrink: 1 },
  footer: (stage: boolean, zen: boolean) => ({
    flexDirection: 'row',
    alignItems: stage ? 'flex-end' : 'center',
    justifyContent: 'space-between',
    gap: theme.space.lg,
    _web: away(zen),
  }),
  figures: (stage: boolean) => ({
    flexShrink: 1,
    flexDirection: stage ? 'row' : 'column',
    gap: stage ? theme.space.xxxl : theme.space.sm,
    marginBottom: stage ? theme.space.sm : 0,
  }),
  figure: (stage: boolean) => ({
    flexDirection: stage ? 'column' : 'row',
    alignItems: stage ? 'flex-start' : 'baseline',
  }),
  figureLabel: (stage: boolean) => ({ width: stage ? undefined : 64 }),
  figureValue: (stage: boolean, long: boolean) => ({
    fontFamily: theme.fonts.semibold,
    fontSize: stage ? 28 : long ? 17 : 22,
    lineHeight: stage ? 34 : 28,
    letterSpacing: stage ? -0.6 : -0.4,
    flexShrink: 1,
  }),
}));
