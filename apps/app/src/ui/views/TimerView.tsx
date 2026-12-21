import { eq } from 'drizzle-orm';
import { useHoldFirstPaint, useLiveQuery } from '@/db/firstLoad';
import { router, useIsFocused } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, Pressable, useWindowDimensions, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';

import { readMovesJson, toMovesJson } from '@/core/cube/moves';
import { parseMoves } from '@/core/cube/state';
import type { Stage, Step } from '@/core/cube/types';
import {
  formatAverage,
  formatDuration,
  formatSolve,
  parseTimeInput,
  type Penalty,
} from '@/core/format/time';
import { bestStages } from '@/core/replay/compare';
import { isPuzzleId } from '@/core/scramble';
import { solveMoves } from '@/core/smartCube/solving';
import { DNF, solveValue } from '@/core/stats/averages';
import { currentOf, measureName, measuresFor } from '@/core/stats/measures';
import { newRecords, type NewRecord } from '@/core/stats/records';
import { worstPenalty } from '@/core/timer/machine';
import { numberForHeight, READY_SCALE } from '@/core/timer/numberSize';
import { useActiveSession, useDatabase, useRepository } from '@/db/DatabaseProvider';
import { requestPersistentStorage } from '@/db/persist';
import { readRows } from '@/db/readRows';
import { solveMovesColumn, solves } from '@/db/schema';
import { useSessionSolves } from '@/db/useSessionSolves';
import { selectStageBests } from '@/db/stageBests';
import { usePreferences } from '@/state/preferences';
import { useFocusMode } from '@/state/focus';
import { useNotice } from '@/state/notice';
import { cubeSolve, useCubeSolve } from '@/state/cubeSolve';
import { useScrambles } from '@/state/scramble';
import { useDevice } from '@/state/device';
import { useUndo } from '@/state/undo';
import { useZen } from '@/state/zen';
import { AccountBadge } from '@/ui/components/AccountBadge';
import { Icon } from '@/ui/components/Icon';
import { Button } from '@/ui/components/Button';
import { Keycap } from '@/ui/components/Keycap';
import { KeyHint } from '@/ui/components/KeyHint';
import { NoticeHost } from '@/ui/components/NoticeHost';
import { SessionHeader } from '@/ui/components/SessionHeader';
import { Sheet } from '@/ui/components/Sheet';
import { DeviceBadge } from '@/ui/components/DeviceBadge';
import { Spoken } from '@/ui/components/Spoken';
import { Text } from '@/ui/components/Text';
import { TextField } from '@/ui/components/TextField';
import { ZEN_BUTTON_SIZE, ZEN_GLYPH_SIZE, ZenButton } from '@/ui/components/ZenButton';
import { fieldLine } from '@/ui/timer/fieldLine';
import { ScrambleTokens } from '@/ui/timer/ScrambleTokens';
import { useSessionBests } from '@/ui/timer/sessionBests';
import { TimerCube, type CubeSpot } from '@/ui/timer/TimerCube';
import { TimeEntry } from '@/ui/timer/TimeEntry';
import { TimerDigits } from '@/ui/timer/TimerDigits';
import { TimerMark } from '@/ui/timer/TimerMark';
import { useTimingDevice, useTyping } from '@/ui/timer/useTyping';
import { useCubeTimer } from '@/ui/timer/useCubeTimer';
import { useTimerEngine } from '@/ui/timer/useTimerEngine';
import { useZenKeys } from '@/ui/timer/useZenKeys';
import { useZenSlide } from '@/ui/timer/useZenSlide';
import { ZoomablePreview } from '@/ui/timer/ZoomablePreview';
import { StageBar, STAGE_BAR_HEIGHT } from '@/ui/cube/StageBar';
import { usePhoneLying, useTabletLying } from '@/ui/desk/shape';
import { away, fading, reach, reachProp } from '@/ui/fade';
import { maximumContentWidth, motion, size, space, stageContentWidth, type } from '@/ui/tokens';
import { breakpoints } from '@/ui/unistyles';
import { useDocumentTitle } from '@/ui/documentTitle';
import { hasKeyboard } from '@/ui/keyboard';
import { highlighted, type PressState } from '@/ui/press';
import { askForReviewAfterBest, useReviewTimer } from '@/ui/review';
import { useSolveShortcuts } from '@/ui/timer/solveShortcuts';

/** When this run of the app began: solves older than it are history. */
const RUN_STARTED_AT = Date.now();

/**
 * Timer screen. The number is the whole screen; holding fades everything
 * else away, and while timing only the number is left, with the mark's hands
 * going round under it. A solve just made offers its penalties under the number;
 * when it's the session's best, the number wears the session's color.
 *
 * When times are typed in, the number is a field instead. Zen mode takes
 * away everything but the number, the scramble and the way back, the mark
 * included.
 *
 * With a smart cube connected, in a 3x3 session, the screen follows it: the
 * scramble's tokens, the cube on the stage in the number's place while it is
 * scrambled, the time by itself, and, after the solve, its stages.
 *
 * Lying down the number is as large as the screen's height takes. A phone is
 * then as in zen mode without having chosen it, and a tablet goes into zen mode
 * by itself (`useZenByTurning`); in both, the last solve keeps its penalties,
 * and the cube what it asks for.
 *
 * `page` is the phone screen; `stage` is the center of the desk layout
 * (wide web, tablets), with a larger number and preview. `showSession` hides the
 * session header where the desk's shelf already shows it; `large` gives the
 * stage's number the room a folded column leaves (tablets).
 */
export function TimerView({
  layout,
  showSession = true,
  large = false,
}: {
  layout: 'page' | 'stage';
  showSession?: boolean;
  large?: boolean;
}) {
  const stage = layout === 'stage';
  // On a phone the preview shares the bottom row with the averages: it grows
  // with the screen, up to a cap, so times of a minute or more still fit.
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const phonePreviewWidth = Math.round(
    Math.min(PHONE_PREVIEW_MAX_WIDTH, (windowWidth - 48) * PHONE_PREVIEW_SHARE),
  );
  const { t: translate, i18n } = useTranslation();
  useDocumentTitle(stage ? null : translate('tabs.timer'));
  const session = useActiveSession();
  const repository = useRepository();
  const database = useDatabase();
  const holdMs = usePreferences((store) => store.holdMs);
  const precision = usePreferences((store) => store.precision);
  const inspection = usePreferences((store) => store.inspection);
  const inspectionVoice = usePreferences((store) => store.inspectionVoice);
  const longAverages = usePreferences((store) => store.longAverages);
  const hideTime = usePreferences((store) => store.hideRunningTime);
  const showUndo = useUndo((store) => store.show);
  const showNotice = useNotice((store) => store.show);
  const focused = useFocusMode((store) => store.active);
  const cubeStart = usePreferences((store) => store.cubeStart);
  const cubePlace = usePreferences((store) => store.cubePlace);
  const cubeWhileSolving = usePreferences((store) => store.cubeWhileSolving);
  const cubePhase = useCubeSolve((store) => store.phase);
  const cubeTurned = useCubeSolve((store) => store.made.length > 0);
  const chosenZen = useZen((store) => store.active);
  const phoneLying = usePhoneLying();
  const tabletLying = useTabletLying();
  /** A phone lying down: zen mode, as long as it lies. */
  const lying = phoneLying && !stage;
  const zen = chosenZen || lying;
  /** Zen mode lying down, on a phone or a tablet: the last solve's buttons stay. */
  const alone = lying || (tabletLying && stage && chosenZen);
  // Before the timer's own keys (see the hook).
  useZenKeys();
  const device = useTimingDevice();
  const timer = device === 'timer';
  const following = device === 'cube';
  const typing = useTyping();
  const byHand = cubeStart === 'hold' && (cubePhase === 'ready' || cubePhase === 'solving');
  const external = timer ? 'timer' : following && !byHand ? 'cube' : null;
  /** What is in the field, kept while a smart timer takes its place. */
  const [draft, setDraft] = useState('');
  /** The phone's keyboard is up for it. */
  const [editing, setEditing] = useState(false);
  /** Typing a time by hand, after the device dropped mid-solve. */
  const [entering, setEntering] = useState<'timer' | 'cube' | null>(null);
  /** The cube dropped mid-solve; the solve it was following is in the air. */
  const [cubeLost, setCubeLost] = useState(false);
  const [typed, setTyped] = useState('');

  const puzzle = isPuzzleId(session.puzzle) ? session.puzzle : '333';
  const scramble = useScrambles((store) => store.current);
  // The first scramble is part of the first paint, not a placeholder swapped in.
  useHoldFirstPaint(scramble === null);
  const showScramblesFor = useScrambles((store) => store.showFor);
  useEffect(() => showScramblesFor(puzzle), [puzzle, showScramblesFor]);

  // Every solve of the session, oldest first. Only what the screen shows is
  // computed: three current measures over the tail and the best headline one
  // (ao5, or mo3 for 6x6 and 7x7).
  const { data: all } = useSessionSolves(session.id);
  const latest = all[all.length - 1];
  const measures = useMemo(() => measuresFor(puzzle, longAverages), [puzzle, longAverages]);
  const sessionBests = useSessionBests(all, measures);
  const averages = useMemo(
    () =>
      measuresFor(puzzle, false)
        .slice(0, 3)
        .map((measure) => ({ name: measureName(measure), value: currentOf(all, measure) })),
    [all, puzzle],
  );
  // Solves are "just made" from the moment the app opens, or the session is
  // switched to: from then on, past the newest solve shown so far (of any
  // session). A session's older last solve is acted on in its own sheet.
  const [fresh, setFresh] = useState({
    sessionId: session.id,
    since: RUN_STARTED_AT,
    newest: RUN_STARTED_AT,
  });
  const newest = latest !== undefined ? Math.max(fresh.newest, latest.createdAt) : fresh.newest;
  if (fresh.sessionId !== session.id) {
    setFresh({ sessionId: session.id, since: fresh.newest + 1, newest });
  } else if (newest !== fresh.newest) {
    setFresh({ ...fresh, newest });
  }
  /** The last solve was made just now, not before the session was in front. */
  const recent =
    latest !== undefined && latest.sessionId === session.id && latest.createdAt >= fresh.since;
  /** It beat every other time of the session. */
  const isBest = useMemo(() => {
    if (!recent || all.length < 2) return false;
    const value = solveValue(latest);
    return value !== DNF && all.every((solve) => solve === latest || solveValue(solve) > value);
  }, [all, latest, recent]);

  // What the last solve was made of, if a smart cube followed it.
  const { data: latestMoves } = useLiveQuery(
    database
      .select({ id: solves.id, movesJson: solveMovesColumn })
      .from(solves)
      .where(eq(solves.id, latest?.id ?? '')),
    [latest?.id],
  );
  const stored = latestMoves[0]?.id === latest?.id ? latestMoves[0]?.movesJson : null;
  const steps = useMemo(
    () => (recent && stored ? (readMovesJson(stored, latest?.scramble)?.analysis.steps ?? []) : []),
    [recent, stored, latest?.scramble],
  );
  const stageBests = useBestStages(
    session.id,
    latest?.penalty === 'dnf' ? null : latest?.id,
    steps,
  );

  const idleText = latest
    ? formatSolve(latest.timeMs, latest.penalty, precision)
    : formatDuration(0, precision);

  const warnings = useMemo(
    () =>
      inspectionVoice
        ? {
            texts: [
              translate('timer.warning', { seconds: 8 }),
              translate('timer.warning', { seconds: 12 }),
            ] as const,
            language: i18n.language,
          }
        : null,
    [inspectionVoice, translate, i18n.language],
  );

  const announce = (records: NewRecord[]) => {
    const [first, ...others] = records;
    if (!first) return;
    // The solve that set it is saved, but not yet among `all`.
    askForReviewAfterBest({
      solveCount: all.length + 1,
      oldestSolveAt: all[0]?.createdAt ?? null,
    });
    // Several bests share one line: their values are already on the screen.
    if (others.length === 0) {
      const value = formatDuration(Math.round(first.value), precision);
      showNotice('record', translate('notice.best', { name: first.name }), value);
    } else {
      const names = records.map((record) => record.name);
      const last = names.pop();
      showNotice('record', translate('notice.bests', { names: names.join(', '), last }));
    }
  };

  /** False when there's no scramble to save it with yet. */
  const save = (
    ms: number,
    penalty: Penalty = 'none',
    inspectionMs?: number,
    movesJson: string | null = null,
  ): boolean => {
    const current = useScrambles.getState().current;
    if (!current) return false;
    useScrambles.getState().advance();
    const solve = {
      sessionId: session.id,
      timeMs: ms,
      penalty,
      inspectionMs,
      scramble: current,
      puzzle,
      movesJson,
    };
    const records = newRecords([...all, solve], measures, sessionBests());
    const store = async (): Promise<void> => {
      try {
        await repository.addSolve(solve);
        announce(records);
        void requestPersistentStorage();
      } catch (error) {
        console.warn('Saving a solve failed:', error);
        const message = translate('timer.notSaved', { time: formatDuration(ms, precision) });
        showUndo(message, () => void store(), translate('errors.tryAgain'));
      }
    };
    void store();
    return true;
  };

  const ready = following && cubePhase === 'ready';
  const { gesture, state, text, inspectionLevel, cube } = useTimerEngine({
    holdMs,
    precision,
    inspection,
    external,
    manual: typing,
    surface: 'tabs',
    hideTime,
    warnings,
    idleText,
    // A DNF rolls down from its raw time; +2 from the time with the penalty.
    idleMs: latest ? latest.timeMs + (latest.penalty === 'plus2' ? 2000 : 0) : 0,
    keepZero: ready,
    enabled: scramble !== null,
    onFinish: ({ ms, penalty, inspectionMs, byHand: stoppedByHand }) => {
      setCubeLost(false);
      if (stoppedByHand) cubeSolve.stop();
      const followed = cubeSolve.takeResult();
      if (!followed) {
        // The inspection ran out just as the first turn came.
        if (cubeSolve.rest()) cube.cancel();
        save(ms, penalty, inspectionMs);
        return;
      }
      const { brand } = useDevice.getState();
      const moves = parseMoves(useScrambles.getState().current ?? '');
      const made = brand && moves ? solveMoves(moves, followed, brand) : null;
      save(ms, worstPenalty(penalty, followed.penalty), inspectionMs, made && toMovesJson(made));
      if (followed.oneLeft) showNotice('done', translate('cube.oneLeft'));
    },
    onStart: () => cubeSolve.start(),
    onCancel: () => cubeSolve.drop(),
    onDeviceLost: (kind) => {
      setCubeLost(kind === 'cube');
      showUndo(
        translate(kind === 'cube' ? 'cube.lostDuringSolve' : 'smartTimer.lostDuringSolve'),
        () => {
          setTyped('');
          setEntering(kind);
        },
        translate('smartTimer.enterTime'),
      );
    },
  });
  useCubeTimer(following, puzzle === '333' ? scramble : null, cube, inspection);

  const typedMs = parseTimeInput(typed);
  const saveTyped = () => {
    if (typedMs === null) return;
    if (!save(typedMs)) return;
    setEntering(null);
    setCubeLost(false);
  };

  // The number's color: ink; during inspection yellow past 8 s and red past
  // 12 s; and at rest the color of good times on a best.
  const { theme, rt: runtime } = useUnistyles();
  const numberColors = useMemo(
    () => [theme.colors.ink, theme.colors.warning, theme.colors.danger, theme.good.text] as const,
    [theme.colors.ink, theme.colors.warning, theme.colors.danger, theme.good.text],
  );
  // Scrambled, the cube shows zero, which is no time of anyone's.
  const wearsAccent = isBest && !ready;
  const best = useSharedValue(wearsAccent);
  useEffect(() => best.set(wearsAccent), [best, wearsAccent]);
  const numberLevel = useDerivedValue(() => {
    const phase = state.value.phase;
    const resting = phase === 'idle' || phase === 'stopping';
    return resting && best.value ? 3 : inspectionLevel.value;
  });

  const hint =
    following && !byHand
      ? translate(ready ? 'cube.startsTurning' : 'cube.scrambleToStart')
      : timer
        ? inspection
          ? translate('timer.tapToInspectWithTimer')
          : translate('timer.handsOnTimer')
        : inspection
          ? translate('timer.tapToInspect')
          : translate('timer.holdToStart');
  // On a computer the space bar drives the timer: the hint names the key.
  const keyboardHint =
    !hasKeyboard || (following && !byHand)
      ? null
      : timer
        ? inspection
          ? 'timer.pressSpaceToInspectWithTimer'
          : null
        : inspection
          ? 'timer.pressSpaceToInspect'
          : 'timer.holdSpaceToStart';

  // Where the cube is, and where it can go: measured, as the scramble's length
  // and the screen's height decide how much room there is.
  const unsolved = following && cubePhase === 'unsolved';
  const solving = following && cubePhase === 'solving';
  const cubeInTimer = following || cubeLost;
  const cornerWidth = stage ? STAGE_PREVIEW_WIDTH : phonePreviewWidth;
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const [middle, setMiddle] = useState({ top: 0, height: 0 });
  const [rowHeight, setRowHeight] = useState(0);
  const measured = room.width > 0 && middle.height > 0 && rowHeight > 0;
  const reduceMotion = useReducedMotion();
  const side = stage
    ? space.xxl
    : lying
      ? Math.max(runtime.insets.left, runtime.insets.right, space.xl)
      : space.xl;
  const stagesGap = stage ? space.xxxl : space.xxl;
  /** A keyboard of its own (Bluetooth) leaves the whole screen, with the system's bar under it. */
  const covered = editing && (Platform.OS === 'web' || room.height < windowHeight * COVERED_SHARE);
  /** The cube beside the number while it is solved: lying down there is no room under it. */
  const cubeBeside = lying && solving && cubeWhileSolving && !hideTime;
  // A longer time shrinks to the column's width (TimerDigits).
  const {
    fontSize: numberSize,
    lineHeight: numberLine,
    letterSpacing: numberSpacing,
  } = alone
    ? lyingNumber({ phone: lying, height: middle.height, windowHeight, following })
    : numberType(windowWidth, stage, large);
  const below = belowNumber(numberLine);
  const numberFit = {
    fontSize: numberSize,
    letterSpacing: numberSpacing,
    minWidth: stage ? STAGE_DIGITS_MIN_WIDTH : DIGITS_MIN_WIDTH,
    width: room.width > 0 ? room.width - 2 * side - (cubeBeside ? BESIDE_CUBE + BESIDE_GAP : 0) : 0,
    scale: reduceMotion ? 1 : READY_SCALE,
  };
  const neededBelow = below + ACTIONS_HEIGHT + stagesGap + STAGE_BAR_HEIGHT - middle.height / 2;
  // On a short desk the number goes up a little, as far as it can, to leave the stages their room.
  const free = middle.height / 2 - (below + ACTIONS_HEIGHT);
  const lift = stage && following && neededBelow > 0 && neededBelow <= free ? neededBelow : 0;
  const spots = cubeSpots({
    stage,
    room,
    middle,
    rowHeight,
    cornerWidth,
    below,
    side,
    bottom: stage ? space.xl : space.md,
    lift,
    instead: hideTime,
    beside: lying,
    edge: alone ? space.lg : 0,
  });
  /** Beside the cube, the number goes up to the middle of the screen, the scramble gone. */
  const rise = cubeBeside ? middle.top + middle.height / 2 - room.height / 2 : 0;
  // Where it wouldn't be seen well, it stays in its corner.
  const onStage =
    following &&
    cubePhase === 'scrambling' &&
    cubeTurned &&
    cubePlace === 'stage' &&
    spots.stage.size >= SMALLEST_STAGE;
  const cubeSpot = solving ? spots.run : onStage ? spots.stage : spots.corner;
  const cubeShown = focused
    ? solving && cubeWhileSolving && spots.run.size >= SMALLEST_RUN
    : onStage || !zen;
  /** Under the actions there is room for the stages, or for what to do about the cube. */
  const roomBelow = neededBelow <= lift;
  const cubeInWordsPlace = following && hideTime && cubeWhileSolving;

  // A solve hides everything but the number; zen mode, everything but the
  // number, the scramble and the way back. What is hidden can't be touched,
  // from the same phase on the UI thread (`reach`): React hears late that a
  // solve ended, and the first tap on the header was lost.
  const chromeStyle = useAnimatedStyle(() => {
    const phase = state.value.phase;
    const hidden = phase !== 'idle' && phase !== 'stopping';
    return {
      opacity: withTiming(hidden ? 0 : 1, { duration: motion.base, ...fading }),
      ...reach(!hidden),
    };
  });
  // The header fades as the rest of the chrome, and is out of reach in zen mode too.
  const headerFrameStyle = useAnimatedStyle(() => {
    // Turning the phone takes it at once: fading, it would cross the scramble.
    if (lying) return { opacity: 0, ...reach(false) };
    const phase = state.value.phase;
    const hidden = phase !== 'idle' && phase !== 'stopping';
    return {
      opacity: withTiming(hidden ? 0 : 1, { duration: motion.base, ...fading }),
      ...reach(!(zen || hidden)),
    };
  });
  // The cube takes the number's place, and what is around it, while it is scrambled.
  const stageStyle = useAnimatedStyle(() => ({
    opacity: withTiming(onStage ? 0 : 1, { duration: motion.base, ...fading }),
  }));
  const restStyle = useAnimatedStyle(() => {
    if (lying) return { opacity: 0, ...reach(false) };
    const phase = state.value.phase;
    const hidden = zen || onStage || (phase !== 'idle' && phase !== 'stopping');
    return {
      opacity: withTiming(hidden ? 0 : 1, { duration: motion.base, ...fading }),
      ...reach(!hidden),
    };
  });
  // Lying down, zen mode keeps what there is to do with the last solve.
  const keptAway = (zen && !alone) || onStage;
  const keptStyle = useAnimatedStyle(() => {
    const phase = state.value.phase;
    const hidden = keptAway || (phase !== 'idle' && phase !== 'stopping');
    return {
      opacity: withTiming(hidden ? 0 : 1, { duration: motion.base, ...fading }),
      ...reach(!hidden),
    };
  });
  const tokensStyle = useAnimatedStyle(() => {
    const phase = state.value.phase;
    const hidden = ready || (phase !== 'idle' && phase !== 'stopping');
    return { opacity: withTiming(hidden ? 0 : 1, { duration: motion.base, ...fading }) };
  });
  const rest = {
    pointerEvents: reachProp(!(zen || focused || onStage)),
    'aria-hidden': zen || focused || onStage,
    importantForAccessibility: zen || focused || onStage ? 'no-hide-descendants' : 'auto',
  } as const;
  const detail = {
    pointerEvents: reachProp(!(zen || focused)),
    'aria-hidden': zen || focused,
    importantForAccessibility: zen || focused ? 'no-hide-descendants' : 'auto',
  } as const;

  const kept = {
    pointerEvents: reachProp(!(keptAway || focused)),
    'aria-hidden': keptAway || focused,
    importantForAccessibility: keptAway || focused ? 'no-hide-descendants' : 'auto',
  } as const;
  /** The hint stays in zen mode only to say that the cube starts the time. */
  const hintKept = alone && ready;

  const uncovered = useIsFocused();
  useReviewTimer(uncovered);
  const digitsStyle = useAnimatedStyle(() => {
    const phase = state.value.phase;
    const scale = phase === 'ready' && !reduceMotion ? READY_SCALE : 1;
    // At once, so not a frame of the time shows.
    if (hideTime && phase === 'running') return { opacity: 0, transform: [{ scale: 1 }] };
    return {
      opacity: withTiming(phase === 'holding' ? 0.35 : 1, { duration: motion.quick, ...fading }),
      transform: [{ scale: withTiming(scale, { duration: motion.quick }) }],
    };
  });

  const wordStyle = useAnimatedStyle(() => {
    const shown = hideTime && !cubeInWordsPlace && state.value.phase === 'running';
    return { opacity: shown ? withTiming(1, { duration: motion.quick, ...fading }) : 0 };
  });

  // The actions belong to the last solve. Once it's gone (deleted, here or
  // elsewhere), they don't pass to the one before: a second ⌫ by mistake would
  // delete it. They come back with the next solve, or with this one undone.
  // (The rows of the session before stay until the new ones are read: which
  // session the last solve is of comes from the solve.)
  const topSession = latest?.sessionId ?? session.id;
  const [top, setTop] = useState({ sessionId: topSession, id: latest?.id, at: latest?.createdAt });
  const [goneAt, setGoneAt] = useState<number | null>(null);
  if (top.sessionId !== topSession || top.id !== latest?.id) {
    const sameSession = top.sessionId === topSession;
    if (sameSession && top.at !== undefined && (latest === undefined || latest.createdAt < top.at))
      setGoneAt(top.at);
    else if (!sameSession) setGoneAt(null);
    setTop({ sessionId: topSession, id: latest?.id, at: latest?.createdAt });
  }
  // The actions (and their keys) come with a solve made just now, here and on
  // the desk, and leave the screen clean otherwise: an old time's are in its sheet.
  const acted =
    latest !== undefined && recent && (goneAt === null || latest.createdAt >= goneAt)
      ? latest
      : undefined;
  const offered = acted !== undefined;

  const setPenalty = (penalty: Penalty) => {
    if (!acted) return;
    void repository.setPenalty(acted.id, acted.penalty === penalty ? 'none' : penalty);
  };

  const remove = async () => {
    if (!acted) return;
    const deleted = await repository.deleteSolve(acted.id);
    if (deleted) showUndo(translate('times.deleted'), () => void repository.restoreSolve(deleted));
  };

  // Not when typing times (2 is a digit). In zen mode nothing is deleted: its
  // undo wouldn't show (lying down it does).
  // Nor while the cube has the number's place, or its zero: what they change isn't seen.
  useSolveShortcuts(offered && !focused && !entering && !typing && !onStage && !ready, {
    plusTwo: () => setPenalty('plus2'),
    dnf: () => setPenalty('dnf'),
    remove: zen && !alone ? undefined : () => void remove(),
  });

  // On a phone the zen button comes before the other icons, and takes their
  // place in the corner when they leave.
  // The zen button comes before the header's other two, on a phone and on a
  // tablet. On the web's desk, and where there is no header, it keeps the corner.
  const zenInHeader = !stage || (Platform.OS !== 'web' && showSession);
  const zenSlide = useZenSlide(chosenZen, BADGES_WIDTH);

  // A notice takes the header's place, and gives it back as it leaves.
  const noticeShown = useNotice((store) => store.notice !== null);
  const headerStyle = useAnimatedStyle(() => ({
    opacity: noticeShown
      ? withTiming(0, { duration: motion.quick, ...fading })
      : withDelay(
          motion.quick,
          withTiming(1, { duration: motion.quick, ...fading }),
          fading.reduceMotion,
        ),
  }));

  const actions = acted ? (
    <View style={styles.actionsRow}>
      <PenaltyPill
        label="+2"
        kind="plus2"
        shortcut={typing ? null : '2'}
        active={acted.penalty === 'plus2'}
        onPress={() => setPenalty('plus2')}
      />
      <PenaltyPill
        label="DNF"
        kind="dnf"
        shortcut={typing ? null : 'D'}
        active={acted.penalty === 'dnf'}
        onPress={() => setPenalty('dnf')}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={translate('times.delete')}
        onPress={remove}
        hitSlop={6}
        style={({ pressed }) => styles.pill('none', false, pressed)}
      >
        {(state: PressState) => (
          <>
            <Icon name="trash" tone="danger" size={18} />
            {typing ? null : <KeyHint keys={['⌫']} shown={!!state.hovered} />}
          </>
        )}
      </Pressable>
    </View>
  ) : null;

  return (
    <KeyboardAvoidingView style={styles.page} behavior="padding" enabled={typing && uncovered}>
      <View
        style={lying ? styles.columnLying(covered) : styles.column(stage, alone)}
        onLayout={({ nativeEvent: { layout: frame } }) =>
          setRoom({ width: frame.width, height: frame.height })
        }
      >
        {showSession ? (
          <Animated.View style={[styles.headerFrame(zen, lying), headerFrameStyle]} {...detail}>
            <Animated.View style={[styles.header, headerStyle]} pointerEvents="box-none">
              <Animated.View style={[styles.sessionName, zenSlide.iconsStyle]}>
                <SessionHeader />
              </Animated.View>
              <Animated.View style={[styles.badges(zenInHeader), zenSlide.iconsStyle]}>
                <DeviceBadge />
                {/* The way to Settings, which begins with the account. */}
                <AccountBadge opens="settings" />
              </Animated.View>
            </Animated.View>
          </Animated.View>
        ) : null}
        <Animated.View
          style={[styles.scramble(stage && !showSession, lying), tokensStyle]}
          aria-hidden={ready || focused}
        >
          <ScrambleTokens
            scramble={scramble}
            puzzle={puzzle}
            placeholder={translate('timer.generating')}
            followed={following}
            roomy={
              lying
                ? editing
                  ? LYING_SCRAMBLE_TYPING
                  : LYING_SCRAMBLE
                : stage && Platform.OS !== 'web'
                  ? alone
                    ? ALONE_SCRAMBLE
                    : STAGE_SCRAMBLE
                  : undefined
            }
            paired={lying}
            maxHeight={stage || room.height === 0 ? undefined : room.height * SCRAMBLE_SHARE}
          />
        </Animated.View>

        {typing ? (
          <TimeEntry
            text={draft}
            onChangeText={setDraft}
            onSave={(ms) => save(ms)}
            onEditing={setEditing}
            waiting={scramble === null}
            last={latest ? { text: idleText, best: isBest } : null}
            actions={
              actions ? (
                <Animated.View style={[styles.typingActions(zen && !alone), keptStyle]} {...kept}>
                  {actions}
                </Animated.View>
              ) : null
            }
            stage={stage}
            lying={lying}
          />
        ) : (
          <View
            style={styles.stage}
            onLayout={({ nativeEvent: { layout: frame } }) =>
              setMiddle({ top: frame.y, height: frame.height })
            }
          >
            <View style={styles.lifted(lift)}>
              <GestureDetector gesture={gesture}>
                <View
                  style={
                    lying
                      ? styles.touchAreaLying(cubeBeside ? BESIDE_CUBE + BESIDE_GAP : 0, rise)
                      : styles.touchArea
                  }
                  accessibilityHint={hint}
                >
                  <Animated.View style={stageStyle}>
                    <Animated.View style={digitsStyle}>
                      <TimerDigits
                        text={text}
                        initialText={idleText}
                        style={
                          alone
                            ? styles.digitsAlone(numberSize, numberLine, numberSpacing)
                            : stage
                              ? styles.digitsStage(large)
                              : styles.digits
                        }
                        level={numberLevel}
                        colors={numberColors}
                        accessibilityLabel={translate('tabs.timer')}
                        fit={numberFit}
                      />
                    </Animated.View>
                    <Animated.View
                      style={[styles.wordFrame, wordStyle]}
                      pointerEvents="none"
                      aria-hidden
                    >
                      <Text
                        numberOfLines={1}
                        allowFontScaling={false}
                        style={stage || lying ? styles.wordStage(large) : styles.word}
                      >
                        {translate('timer.running')}
                      </Text>
                    </Animated.View>
                  </Animated.View>
                  {/* Room under the number: the hint before the first solve, the
                    actions (drawn above the touch area) after it. */}
                  <View style={lying ? styles.hintLying : styles.belowDigits}>
                    {zen ? null : (
                      <View style={styles.mark(cubeInWordsPlace ? spots.run.size / 2 : 0)}>
                        <TimerMark state={state} holdMs={external ? 0 : holdMs} />
                      </View>
                    )}
                    <Animated.View
                      style={[
                        styles.hintFrame((zen && !hintKept) || onStage),
                        hintKept ? keptStyle : restStyle,
                      ]}
                      {...(hintKept ? kept : rest)}
                    >
                      {latest && !ready ? null : (
                        <Text variant="caption" tone="graphite" style={styles.hint}>
                          {keyboardHint ? (
                            <Trans i18nKey={keyboardHint} components={{ key: <Keycap /> }} />
                          ) : (
                            hint
                          )}
                        </Text>
                      )}
                    </Animated.View>
                  </View>
                </View>
              </GestureDetector>

              {lying && (offered || unsolved) && !ready ? (
                // Lying down the buttons and what the cube asks for share one line.
                <Animated.View style={[styles.actionsLying(keptAway), keptStyle]} {...kept}>
                  {actions}
                  {unsolved ? (
                    <View style={styles.askLying}>
                      <Text variant="caption" tone="graphite">
                        {translate('cube.solveFirst')}
                      </Text>
                      <Button
                        label={translate('cube.alreadySolved')}
                        onPress={() => void useDevice.getState().resetCube()}
                      />
                    </View>
                  ) : null}
                </Animated.View>
              ) : null}

              {offered && !ready && !lying ? (
                // A sibling layer above the touch area, so tapping an action never
                // starts the timer. Disabled while timing.
                <Animated.View
                  style={[
                    alone
                      ? styles.actionsAlone(below, keptAway)
                      : stage
                        ? styles.actionsStage(zen || onStage, large)
                        : styles.actions(zen || onStage),
                    keptStyle,
                  ]}
                  {...kept}
                >
                  {actions}
                </Animated.View>
              ) : null}

              {unsolved && !roomBelow ? null : unsolved ? (
                <Animated.View
                  style={[
                    styles.under(below + (offered ? ACTIONS_HEIGHT + BAR_GAP : 0)),
                    chromeStyle,
                  ]}
                  pointerEvents={reachProp(!focused)}
                >
                  <View style={styles.ask}>
                    <Text tone="graphite" style={styles.hint}>
                      {translate('cube.solveFirst')}
                    </Text>
                    <Button
                      label={translate('cube.alreadySolved')}
                      onPress={() => void useDevice.getState().resetCube()}
                    />
                  </View>
                </Animated.View>
              ) : steps.length > 0 && roomBelow && !ready ? (
                <Animated.View
                  style={[styles.under(below + ACTIONS_HEIGHT + stagesGap), keptStyle]}
                  {...kept}
                >
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => latest && router.push(`/solve/${latest.id}`)}
                    style={(pressState: PressState) =>
                      styles.bar(stage, highlighted(pressState), keptAway)
                    }
                  >
                    <StageBar
                      steps={steps}
                      best={stageBests}
                      precision={precision}
                      label={translate('cube.seeStages')}
                    />
                  </Pressable>
                </Animated.View>
              ) : null}
            </View>
          </View>
        )}

        {/* While a time is typed on a phone, its room is the keyboard's. It stays
            out until the field is empty, so Save doesn't move under the finger. */}
        {typing && !stage && (editing || draft) ? null : (
          <Animated.View
            style={[
              alone ? styles.footerAside(zen || onStage, side) : styles.footer(zen || onStage),
              restStyle,
            ]}
            {...rest}
          >
            <View
              style={styles.bottomRow}
              onLayout={(event) => setRowHeight(event.nativeEvent.layout.height)}
            >
              {unsolved && !roomBelow ? (
                // Under the number there is no room for it.
                <View style={styles.askInRow}>
                  <Text variant="caption" tone="graphite">
                    {translate('cube.solveFirst')}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void useDevice.getState().resetCube()}
                    style={(pressState: PressState) => styles.askButton(highlighted(pressState))}
                  >
                    <Text variant="caption" style={styles.askLabel}>
                      {translate('cube.alreadySolved')}
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.averages(stage)}>
                  {averages.map((average) => (
                    <Average
                      key={average.name}
                      label={average.name}
                      value={formatAverage(average.value, precision)}
                      wide={stage}
                    />
                  ))}
                </View>
              )}
              {cubeInTimer ? (
                // The cube's corner: it is drawn over the screen, to leave it.
                <View style={{ width: cornerWidth, height: cornerWidth * PREVIEW_SHAPE }} />
              ) : (
                <ZoomablePreview
                  scramble={scramble}
                  puzzle={puzzle}
                  width={cornerWidth}
                  openLabel={translate('timer.enlargePreview')}
                  closeLabel={translate('timer.closePreview')}
                />
              )}
            </View>
          </Animated.View>
        )}

        {cubeInTimer && measured ? (
          <TimerCube
            spot={cubeSpot}
            size={Math.round(Math.max(spots.stage.size, spots.corner.size, spots.run.size))}
            shown={cubeShown}
            touchable={!focused}
            away={!following}
            label={translate('bluetooth.liveCube')}
          />
        ) : null}

        {!zenInHeader || lying ? null : (
          <Animated.View
            style={[styles.zen(stage), chromeStyle]}
            pointerEvents={reachProp(!focused)}
          >
            <Animated.View style={zenSlide.buttonStyle}>
              <ZenButton />
            </Animated.View>
          </Animated.View>
        )}
      </View>

      {!zenInHeader ? (
        <Animated.View style={[styles.zenStage, chromeStyle]} pointerEvents={reachProp(!focused)}>
          <ZenButton />
        </Animated.View>
      ) : null}

      <Announcer following={following} />
      {stage && uncovered ? <NoticeHost /> : null}

      <Sheet
        visible={entering !== null}
        title={translate('smartTimer.enterTimeTitle')}
        onClose={() => setEntering(null)}
      >
        <TextField
          label={translate(entering === 'cube' ? 'cube.timeLabel' : 'smartTimer.timeLabel')}
          value={typed}
          onChangeText={setTyped}
          placeholder="12.34"
          keyboardType="decimal-pad"
          autoFocus
          returnKeyType="done"
          onSubmitEditing={saveTyped}
        />
        <View style={styles.sheetActions}>
          <Text variant="caption" tone="graphite" tabular style={styles.typedPreview}>
            {typedMs === null ? ' ' : formatDuration(typedMs, precision)}
          </Text>
          <Button label={translate('common.save')} kind="primary" onPress={saveTyped} />
        </View>
      </Sheet>
    </KeyboardAvoidingView>
  );
}

/** Says what the cube asks for, to who can't see it. */
function Announcer({ following }: { following: boolean }) {
  const { t: translate } = useTranslation();
  const phase = useCubeSolve((store) => store.phase);
  const undo = useCubeSolve((store) => store.progress.undo);
  const text = !following
    ? ''
    : phase === 'unsolved'
      ? translate('cube.solveFirst')
      : phase === 'ready'
        ? translate('cube.scrambled')
        : phase === 'scrambling' && undo !== null
          ? translate('cube.undo', { move: undo })
          : '';
  return <Spoken>{text}</Spoken>;
}

/** The stages of a solve that no other of the session beat, once they are known. */
function useBestStages(
  sessionId: string,
  solveId: string | null | undefined,
  steps: readonly Step[],
): readonly Stage[] {
  const database = useDatabase();
  const [found, setFound] = useState<{ solveId: string; stages: Stage[] } | null>(null);
  useEffect(() => {
    if (!solveId || steps.length === 0) return;
    let current = true;
    readRows(selectStageBests(database, sessionId))
      .then(([bests]) => {
        if (current && bests) setFound({ solveId, stages: bestStages(steps, bests) });
      })
      .catch((error: unknown) => console.warn('Reading the best stages failed:', error));
    return () => {
      current = false;
    };
  }, [database, sessionId, solveId, steps]);
  return found !== null && found.solveId === solveId ? found.stages : NO_STAGES;
}

const NO_STAGES: readonly Stage[] = [];

/** The number's type in this layout, as `digits` / `digitsStage` choose it. */
function numberType(windowWidth: number, stage: boolean, large: boolean) {
  const { timer, timerLarge, timerDesk, timerDeskLarge } = type;
  return stage
    ? large || windowWidth >= breakpoints.xl
      ? timerDeskLarge
      : timerDesk
    : windowWidth >= breakpoints.md
      ? timerLarge
      : timer;
}

/**
 * The number's type lying down, alone on the screen: what the height leaves
 * over the buttons and, with a cube on a tablet, over the stages.
 */
function lyingNumber({
  phone,
  height,
  windowHeight,
  following,
}: {
  phone: boolean;
  /** The room measured for the number and what is under it. */
  height: number;
  windowHeight: number;
  following: boolean;
}) {
  // Not measured yet, or still as it was standing up: never more than the window leaves.
  const most = windowHeight - (phone ? LYING_AROUND : ALONE_AROUND);
  const free = height > 0 ? Math.min(height, most) : most;
  const reserved = phone
    ? LYING_ACTIONS
    : ACTIONS_HEIGHT + 2 * space.md + (following ? space.xxxl + STAGE_BAR_HEIGHT : 0);
  return numberForHeight(free - reserved, {
    largest: phone ? size.numberLying : size.numberLyingLarge,
    smallest: type.timer.fontSize,
    tight: phone,
  });
}

/** From the middle of the screen's room for the number to the top of what is under it. */
function belowNumber(lineHeight: number) {
  return (lineHeight - ACTIONS_HEIGHT) / 2 + space.md;
}

/** Where the cube goes, in the column's own measures. */
function cubeSpots({
  stage,
  room,
  middle,
  rowHeight,
  cornerWidth,
  below,
  side,
  bottom,
  lift,
  instead,
  beside,
  edge,
}: {
  stage: boolean;
  room: { width: number; height: number };
  middle: { top: number; height: number };
  rowHeight: number;
  cornerWidth: number;
  below: number;
  side: number;
  bottom: number;
  /** How much the number went up. */
  lift: number;
  /** While it is solved, the cube is in the number's place, not under it. */
  instead: boolean;
  /** While it is solved, the cube is at the number's right (a phone lying down). */
  beside: boolean;
  /** What the cube under the number keeps from the bottom, where the number takes the height. */
  edge: number;
}): Record<'corner' | 'stage' | 'run', CubeSpot> {
  const center = middle.top + middle.height / 2;
  const width = room.width - 2 * side;
  const largest = stage ? STAGE_CUBE : PHONE_CUBE;
  // What is under it is away, so it may reach there.
  const reach = Math.min(center - middle.top, room.height - center) * 2;
  const onStage = Math.max(1, Math.min(largest, width, reach));
  const cornerSize = Math.round(cornerWidth * PREVIEW_SHAPE * CORNER_REACH);
  const top = center - lift + below + ACTIONS_HEIGHT + BAR_GAP;
  const under = Math.max(1, Math.min(onStage * RUN_SHARE, room.height - edge - top));
  const x = room.width / 2;
  return {
    corner: {
      x: room.width - side - cornerSize / 2,
      y: room.height - bottom - rowHeight / 2,
      size: cornerSize,
    },
    stage: { x, y: center, size: onStage },
    run: instead
      ? { x, y: center, size: onStage }
      : beside
        ? {
            x: room.width - side - BESIDE_CUBE / 2,
            y: room.height / 2,
            size: Math.max(1, Math.min(BESIDE_CUBE, room.height)),
          }
        : { x, y: top + under / 2, size: under },
  };
}

type PillKind = 'plus2' | 'dnf' | 'none';

function PenaltyPill({
  label,
  kind,
  shortcut,
  active,
  onPress,
}: {
  label: string;
  kind: PillKind;
  /** Its key on a computer, shown while hovered; null when it has none. */
  shortcut: string | null;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      aria-pressed={active}
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => styles.pill(kind, active, pressed)}
    >
      {(state: PressState) => (
        <>
          <Text variant={active ? 'bodyStrong' : 'body'} style={styles.pillText(kind, active)}>
            {label}
          </Text>
          {shortcut ? <KeyHint keys={[shortcut]} shown={!!state.hovered} /> : null}
        </>
      )}
    </Pressable>
  );
}

/** A current average: one line beside the preview, or a column on the stage. */
function Average({ label, value, wide }: { label: string; value: string; wide: boolean }) {
  return (
    <View style={styles.average(wide)}>
      <Text
        variant="caption"
        tone="graphite"
        numberOfLines={1}
        maxFontSizeMultiplier={AVERAGE_TEXT_SCALE}
        style={styles.averageLabel(wide)}
      >
        {label}
      </Text>
      <Text
        variant="statistic"
        tabular
        numberOfLines={1}
        maxFontSizeMultiplier={AVERAGE_TEXT_SCALE}
        tone={value === '–' ? 'graphite' : 'ink'}
        style={styles.averageValue(wide)}
      >
        {value}
      </Text>
    </View>
  );
}

/** The scramble preview on the desk's stage. */
const STAGE_PREVIEW_WIDTH = 232;
/** On a phone: this share of the content width, up to the cap. */
const PHONE_PREVIEW_SHARE = 0.52;
const PHONE_PREVIEW_MAX_WIDTH = 176;
/**
 * On a phone, the most of the column a scramble takes before it gets denser
 * (5x5 to 7x7 on a short screen), so it never runs under the number.
 */
const SCRAMBLE_SHARE = 0.32;
/**
 * How far the averages beside the preview follow the system's text size:
 * further, "12.34" no longer fits beside it.
 */
const AVERAGE_TEXT_SCALE = 1.3;

/** The cube's largest size, on the desk and on a phone. */
const STAGE_CUBE = 460;
const PHONE_CUBE = 320;
/** The cube under the number, while it is solved. */
const RUN_SHARE = 0.56;
/** Height of the preview for its width; the cube in its corner reaches a little past it. */
const PREVIEW_SHAPE = 0.75;
const CORNER_REACH = 1.07;

/** A phone lying down: the cube beside the number, and the room between them. */
const BESIDE_CUBE = 240;
const BESIDE_GAP = 40;

/** The most a short scramble's type gets: on a tablet, in its zen lying down, on a phone lying down. */
const STAGE_SCRAMBLE = 28;
const ALONE_SCRAMBLE = 36;
const LYING_SCRAMBLE = 28;
/** The keyboard takes half of the screen. */
const LYING_SCRAMBLE_TYPING = 22;

/** The buttons' row of a phone lying down, with the room over it. */
const LYING_ACTIONS = 48;
/** The least a window lying down keeps for the scramble and its margins, on a phone and a tablet. */
const LYING_AROUND = 108;
const ALONE_AROUND = 200;

/** Smaller than these, it isn't worth it. */
const SMALLEST_STAGE = 150;
const SMALLEST_RUN = 72;

/** Between the actions and what comes under them (the stages keep more room: `stagesGap`). */
const BAR_GAP = 16;

/** Height of the row under the number (hint or actions). */
const ACTIONS_HEIGHT = 44;
/** With less than this of the window left, the keyboard is on the screen. */
const COVERED_SHARE = 0.85;
/** The number keeps at least this width (narrower in a narrower column). */
const DIGITS_MIN_WIDTH = 280;
const STAGE_DIGITS_MIN_WIDTH = 420;

/** The header is one line of text high. */
const HEADER_HEIGHT = 24;
/** How far the zen button reaches past its icon. */
const ZEN_OVERHANG = (ZEN_BUTTON_SIZE - ZEN_GLYPH_SIZE) / 2;
/** The header's other two buttons, Bluetooth and the account. */
const BADGES_WIDTH = 2 * size.headerButton;

const styles = StyleSheet.create((theme, runtime) => ({
  // The zen button comes before them, and their icons end where everything
  // does; where it keeps the stage's corner, it comes after. They are taller
  // than the header's line, which keeps its height.
  badges: (zenInHeader: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: zenInHeader ? ZEN_BUTTON_SIZE : 0,
    // Side by side with the zen button, which keeps a smaller margin than the column.
    marginRight: zenInHeader
      ? -ZEN_OVERHANG
      : ZEN_BUTTON_SIZE - ZEN_OVERHANG - (theme.space.xxl - theme.space.xl),
    marginVertical: (HEADER_HEIGHT - size.headerButton) / 2,
  }),
  sessionName: { flexShrink: 1 },
  // In line with the header, before its two buttons: a place of its own.
  zen: (stage: boolean) => ({
    position: 'absolute',
    top:
      (stage ? theme.space.xxl : runtime.insets.top + theme.space.lg) +
      (HEADER_HEIGHT - ZEN_BUTTON_SIZE) / 2,
    right: (stage ? theme.space.xxl : theme.space.xl) - ZEN_OVERHANG + BADGES_WIDTH,
    zIndex: 1,
  }),
  // The corner of the stage: on the web's desk, or when the header isn't there.
  zenStage: {
    position: 'absolute',
    top: theme.space.xxl + (HEADER_HEIGHT - ZEN_BUTTON_SIZE) / 2,
    right: theme.space.xl - ZEN_OVERHANG,
    zIndex: 1,
  },
  page: { flex: 1, backgroundColor: theme.colors.paper },
  // The stage takes the room the desk gives it, up to a comfortable width.
  column: (stage: boolean, alone: boolean) => ({
    flex: 1,
    width: '100%',
    maxWidth: alone ? undefined : stage ? stageContentWidth : maximumContentWidth,
    alignSelf: 'center',
    paddingTop: stage ? theme.space.xxl : runtime.insets.top + theme.space.lg,
    paddingHorizontal: stage ? theme.space.xxl : theme.space.xl,
    paddingBottom: stage ? theme.space.xl : theme.space.md,
  }),
  // Clear of the camera on either side, so the number stays in the middle.
  columnLying: (covered: boolean) => ({
    flex: 1,
    width: '100%',
    alignSelf: 'center',
    paddingTop: covered
      ? theme.space.md
      : Math.max(runtime.insets.top + theme.space.xs, theme.space.lg + theme.space.xs),
    paddingHorizontal: Math.max(runtime.insets.left, runtime.insets.right, theme.space.xl),
    paddingBottom: covered ? theme.space.xs : Math.max(runtime.insets.bottom, theme.space.lg),
  }),
  // Lying down it is there only for the sheet it may have open.
  headerFrame: (zen: boolean, lying: boolean) => ({
    position: lying ? 'absolute' : 'relative',
    _web: away(zen),
  }),
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  // Without a header above it, the scramble leaves the notices their room.
  scramble: (first: boolean, lying: boolean) => ({
    marginTop: lying ? 0 : first ? theme.space.xxxl : theme.space.xl,
  }),
  sheetActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: -theme.space.sm,
    marginBottom: theme.space.xl,
  },
  typedPreview: { flexShrink: 1 },
  touchArea: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: theme.space.md },
  touchAreaLying: (beside: number, rise: number) => ({
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: beside > 0 ? 0 : LYING_ACTIONS,
    paddingRight: beside,
    transform: [{ translateY: -rise }],
  }),
  // Lying down, as large as the height takes (`lyingNumber`).
  digitsAlone: (fontSize: number, lineHeight: number, letterSpacing: number) => ({
    fontFamily: theme.fonts.semibold,
    fontSize,
    ...fieldLine({ fontSize, lineHeight }),
    letterSpacing,
    fontVariant: ['tabular-nums'],
    color: theme.colors.ink,
    textAlign: 'center',
    padding: 0,
    minWidth: DIGITS_MIN_WIDTH,
  }),
  // Larger number on tablets.
  digits: {
    fontFamily: theme.fonts.semibold,
    fontSize: { xs: theme.type.timer.fontSize, md: theme.type.timerLarge.fontSize },
    lineHeight: { xs: theme.type.timer.lineHeight, md: theme.type.timerLarge.lineHeight },
    letterSpacing: { xs: theme.type.timer.letterSpacing, md: theme.type.timerLarge.letterSpacing },
    fontVariant: ['tabular-nums'],
    color: theme.colors.ink,
    textAlign: 'center',
    padding: 0,
    minWidth: DIGITS_MIN_WIDTH,
  },
  // Largest on the desk's stage, larger still on wide desktops (or `large`).
  digitsStage: (large: boolean) => ({
    fontFamily: theme.fonts.semibold,
    fontSize: {
      xs: large ? theme.type.timerDeskLarge.fontSize : theme.type.timerDesk.fontSize,
      xl: theme.type.timerDeskLarge.fontSize,
    },
    lineHeight: {
      xs: fieldLine(large ? theme.type.timerDeskLarge : theme.type.timerDesk).lineHeight,
      xl: fieldLine(theme.type.timerDeskLarge).lineHeight,
    },
    marginVertical: {
      xs: fieldLine(large ? theme.type.timerDeskLarge : theme.type.timerDesk).marginVertical,
      xl: fieldLine(theme.type.timerDeskLarge).marginVertical,
    },
    letterSpacing: {
      xs: large ? theme.type.timerDeskLarge.letterSpacing : theme.type.timerDesk.letterSpacing,
      xl: theme.type.timerDeskLarge.letterSpacing,
    },
    fontVariant: ['tabular-nums'],
    color: theme.colors.ink,
    textAlign: 'center',
    padding: 0,
    minWidth: STAGE_DIGITS_MIN_WIDTH,
  }),
  // With the cube in the number's place, the mark goes under it.
  mark: (reach: number) => ({ transform: [{ translateY: reach }] }),
  lifted: (lift: number) => ({ flex: 1, marginBottom: 2 * lift }),
  under: (top: number) => ({
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    marginTop: top,
    alignItems: 'center',
  }),
  ask: { alignItems: 'center' },
  askInRow: { flexShrink: 1 },
  askButton: (pressed: boolean) => ({
    minHeight: 44,
    justifyContent: 'center',
    opacity: pressed ? 0.7 : 1,
  }),
  askLabel: { fontFamily: theme.fonts.semibold },
  bar: (stage: boolean, pressed: boolean, hidden: boolean) => ({
    width: '100%',
    maxWidth: stage ? 600 : undefined,
    opacity: pressed ? 0.7 : 1,
    _web: away(hidden),
  }),
  hintFrame: (zen: boolean) => ({ _web: away(zen) }),
  hint: { textAlign: 'center' },
  // Over the number, in its place. Sized to fit the narrowest phone.
  wordFrame: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  word: {
    fontFamily: theme.fonts.semibold,
    fontSize: { xs: 64, md: 88 },
    lineHeight: { xs: 72, md: 96 },
    letterSpacing: -2,
  },
  wordStage: (large: boolean) => ({
    fontFamily: theme.fonts.semibold,
    fontSize: { xs: large ? 144 : 112, xl: 144 },
    lineHeight: { xs: large ? 160 : 128, xl: 160 },
    letterSpacing: -4,
  }),
  stage: { flex: 1 },
  hintLying: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: LYING_ACTIONS,
    justifyContent: 'center',
  },
  actionsLying: (hidden: boolean) => ({
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: theme.space.xs,
    height: ACTIONS_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.space.xl,
    zIndex: 1,
    _web: away(hidden),
  }),
  askLying: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
  actionsAlone: (below: number, hidden: boolean) => ({
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    marginTop: below,
    height: ACTIONS_HEIGHT,
    justifyContent: 'center',
    zIndex: 1,
    _web: away(hidden),
  }),
  belowDigits: { height: ACTIONS_HEIGHT, justifyContent: 'center' },
  // Lines up with `belowDigits`: the centered column is digits + gap + actions.
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: theme.space.sm,
  },
  typingActions: (zen: boolean) => ({ _web: away(zen) }),
  actions: (zen: boolean) => ({
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    marginTop: {
      xs: (theme.type.timer.lineHeight - ACTIONS_HEIGHT) / 2 + theme.space.md,
      md: (theme.type.timerLarge.lineHeight - ACTIONS_HEIGHT) / 2 + theme.space.md,
    },
    height: ACTIONS_HEIGHT,
    justifyContent: 'center',
    zIndex: 1,
    _web: away(zen),
  }),
  actionsStage: (zen: boolean, large: boolean) => ({
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    marginTop: {
      xs:
        ((large ? theme.type.timerDeskLarge : theme.type.timerDesk).lineHeight - ACTIONS_HEIGHT) /
          2 +
        theme.space.md,
      xl: (theme.type.timerDeskLarge.lineHeight - ACTIONS_HEIGHT) / 2 + theme.space.md,
    },
    height: ACTIONS_HEIGHT,
    justifyContent: 'center',
    zIndex: 1,
    _web: away(zen),
  }),
  pill: (kind: PillKind, active: boolean, pressed: boolean) => ({
    height: 36,
    minWidth: theme.size.pillMinimumWidth,
    paddingHorizontal: theme.space.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.pill,
    backgroundColor:
      active && kind === 'plus2'
        ? theme.colors.plus2Fill
        : active && kind === 'dnf'
          ? theme.colors.dnfFill
          : theme.colors.wash,
    opacity: pressed ? 0.7 : 1,
  }),
  pillText: (kind: PillKind, active: boolean) => ({
    color: !active
      ? theme.colors.graphite
      : kind === 'plus2'
        ? theme.colors.plus2Text
        : theme.colors.danger,
  }),
  footer: (zen: boolean) => ({ gap: theme.space.lg, _web: away(zen) }),
  // Out of sight and out of the way: the number has its room.
  footerAside: (zen: boolean, side: number) => ({
    position: 'absolute',
    left: side,
    right: side,
    bottom: 0,
    gap: theme.space.lg,
    _web: away(zen),
  }),
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.space.lg,
  },
  // Stacked beside the preview on a phone; side by side on the stage.
  averages: (wide: boolean) => ({
    flexShrink: 1,
    flexDirection: wide ? 'row' : 'column',
    alignSelf: wide ? 'flex-end' : 'center',
    gap: wide ? theme.space.xxxl : theme.space.sm,
  }),
  average: (wide: boolean) => ({
    flexDirection: wide ? 'column' : 'row',
    alignItems: wide ? 'flex-start' : 'baseline',
  }),
  // One width for every label, so the values line up; it grows with the system's text size.
  averageLabel: (wide: boolean) => ({
    width: wide ? undefined : 48 * Math.min(AVERAGE_TEXT_SCALE, Math.max(1, runtime.fontScale)),
  }),
  averageValue: (wide: boolean) => ({
    fontSize: wide ? 28 : 22,
    lineHeight: wide ? 34 : 28,
    flexShrink: 1,
  }),
}));
