import { router, useGlobalSearchParams, useIsFocused, usePathname } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, View } from 'react-native';
import {
  GestureDetector,
  useExclusiveGestures,
  usePanGesture,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { scheduleOnRN } from 'react-native-worklets';

import { useFocusMode } from '@/state/focus';
import { usePreferences } from '@/state/preferences';
import { useZen } from '@/state/zen';
import { Icon } from '@/ui/components/Icon';
import { hasLayer } from '@/ui/components/layers';
import { Segmented, type Segment } from '@/ui/components/Segmented';
import { useDocumentTitle } from '@/ui/documentTitle';
import { Tooltip } from '@/ui/components/Tooltip';
import { useTooltipTrigger } from '@/ui/components/tooltipTrigger';
import { away, fading } from '@/ui/fade';
import { motion, radius, space, stageContentWidth } from '@/ui/tokens';
import { SessionsView } from '@/ui/views/SessionsView';
import { StatsView } from '@/ui/views/StatsView';
import { TimerView } from '@/ui/views/TimerView';
import { TimesView } from '@/ui/views/TimesView';
import { caseNamed } from '@/core/cube/cases';
import { CaseStage } from '@/ui/train/CaseView';
import { ChoosePanel } from '@/ui/train/ChoosePanel';
import { TrainHome } from '@/ui/train/TrainHome';

import { useDeskShape, useHasShelf } from './shape';

const SHELF_WIDTH = 256;
const LEDGER_WIDTH = 384;
/** A column folding away or back: long enough to follow, quick to settle. */
const FOLD_EASING = Easing.bezier(...motion.easeEnter);
/** How far the columns step back while timing. */
const RECEDE = 24;
/** The grip's hit area, straddling the seam: wider for a finger than for a pointer. */
const GRIP_WIDTH = Platform.OS === 'web' ? 24 : 44;
const GRIP_HEIGHT = 96;
/** Standing up, the share of the window the column along the bottom takes. */
const UPRIGHT_SHARE = 0.39;
/**
 * Standing up and whole, the column stops under the session's header: the
 * stage's top margin, the header's line, then halfway to the scramble.
 */
const COVERED_TOP = space.xxl + 24 + space.md;
/** A drag on the grip this long moves the column a step. */
const DRAG_STEP = 24;
const GRIP_MOTION_MS = 200;
const GRIP_EASING = `cubic-bezier(${motion.easeEnter.join(', ')})`;

type LedgerPanel = 'times' | 'stats' | 'sessions';

/**
 * The ledger follows the URL, so a link opens the right panel. Panels switch
 * with `router.navigate`, never `replace`: the desk doesn't mount the tab
 * navigator, so a replace swaps the whole (tabs) route and rebuilds the desk
 * (timer, scramble, shelf) on every switch.
 */
function panelFor(pathname: string, hasShelf: boolean): LedgerPanel {
  if (pathname.startsWith('/stats')) return 'stats';
  if (pathname.startsWith('/sessions') && !hasShelf) return 'sessions';
  return 'times';
}

const PANEL_PATHS = { times: '/', stats: '/stats', sessions: '/sessions' } as const;

/** The Training tab: its cases on the stage, what to train in the ledger. */
const isTraining = (pathname: string) => pathname === '/practice';

/**
 * The web layout for wide screens: one desk instead of four tabs. The timer
 * is the stage in the middle; the ledger on the right holds the times or the
 * stats (and the sessions on medium screens); from 1280 px the sessions get a
 * shelf on the left. Either side folds into the window's edge with the grip
 * on its seam (or the `<` and `>` keys), and the choice is remembered. While timing, both
 * sides fade away like the phone's chrome, and only the number is left.
 */
export function Desk() {
  const { t: translate } = useTranslation();
  // Lying down (and on the web) the ledger is a column on the right; a tablet
  // standing up has it along the bottom.
  const upright = useDeskShape() === 'upright';
  const hasShelf = useHasShelf();
  const pathname = usePathname();
  const panel = panelFor(pathname, hasShelf);
  const training = isTraining(pathname);
  // A case open in the Training tab (`?case=`): it takes the stage, the list a step back.
  const caseParameter = useGlobalSearchParams<{ case?: string }>().case;
  const openCase = training && caseParameter ? (caseNamed(caseParameter) ?? null) : null;
  const shelfCollapsed = usePreferences((store) => store.shelfCollapsed);
  const ledgerCollapsed = usePreferences((store) => store.ledgerCollapsed);
  const setShelfCollapsed = usePreferences((store) => store.setShelfCollapsed);
  const setLedgerCollapsed = usePreferences((store) => store.setLedgerCollapsed);
  const shelfOpen = hasShelf && !shelfCollapsed;
  // Zen mode folds both columns without touching what was chosen for them.
  const zen = useZen((store) => store.active);
  useDocumentTitle(
    translate(
      openCase
        ? openCase.name
        : training
          ? 'tabs.train'
          : panel === 'stats'
            ? 'tabs.stats'
            : panel === 'sessions'
              ? 'tabs.sessions'
              : 'tabs.timer',
    ),
  );
  useDeskShortcuts(hasShelf);
  useLeaveTraining(training, openCase !== null);

  // On a tablet, with the column folded the number takes the room it leaves.
  const large = Platform.OS !== 'web' && (ledgerCollapsed || zen);

  const panels: Segment<LedgerPanel>[] = [
    { value: 'times', label: translate('desk.times') },
    { value: 'stats', label: translate('desk.stats') },
    ...(hasShelf ? [] : [{ value: 'sessions' as const, label: translate('desk.sessions') }]),
  ];

  const ledger = training ? (
    <View style={styles.ledger(upright)}>
      <ChoosePanel item={openCase} />
    </View>
  ) : (
    <View style={styles.ledger(upright)}>
      <View style={styles.ledgerColumn(upright)}>
        <View style={styles.ledgerTabs}>
          <Segmented
            title={translate('desk.panel')}
            hideTitle
            segments={panels}
            value={panel}
            onChange={(next) => router.navigate(PANEL_PATHS[next])}
          />
        </View>
        <View style={styles.ledgerBody}>
          {panel === 'times' ? <TimesView layout="panel" wide={upright} /> : null}
          {panel === 'stats' ? <StatsView layout="panel" wide={upright} /> : null}
          {panel === 'sessions' ? <SessionsView layout="panel" /> : null}
        </View>
      </View>
    </View>
  );

  // The same views in the same places lying down and standing up, so turning
  // the tablet keeps the timer as it is, also in the middle of a solve.
  return (
    <View style={styles.desk(upright)}>
      {hasShelf ? (
        <Fold open={shelfOpen && !zen} width={SHELF_WIDTH} edge="left">
          <View style={styles.shelf}>
            <SessionsView layout="shelf" />
          </View>
        </Fold>
      ) : null}

      <View style={styles.stage}>
        {/* The timer leaves with its keys: nothing is timed under the cases. */}
        {openCase ? (
          <CaseStage item={openCase} />
        ) : training ? (
          <TrainHome layout="stage" back={!shelfOpen} />
        ) : (
          <TimerView layout="stage" showSession={!shelfOpen} large={large} />
        )}
        {hasShelf ? (
          <FoldGrip
            side="left"
            open={shelfOpen}
            label={translate(shelfOpen ? 'desk.hideShelf' : 'desk.showShelf')}
            shortcut="<"
            onPress={() => setShelfCollapsed(shelfOpen)}
          />
        ) : null}
        {upright ? null : (
          <FoldGrip
            side="right"
            open={!ledgerCollapsed}
            label={translate(ledgerCollapsed ? 'desk.showLedger' : 'desk.hideLedger')}
            shortcut=">"
            onPress={() => setLedgerCollapsed(!ledgerCollapsed)}
          />
        )}
      </View>

      {upright ? (
        <Rise folded={ledgerCollapsed || zen} onFold={setLedgerCollapsed}>
          {ledger}
        </Rise>
      ) : (
        <Fold open={!ledgerCollapsed && !zen} width={LEDGER_WIDTH} edge="right">
          {ledger}
        </Fold>
      )}
    </View>
  );
}

type RisePlace = 'folded' | 'open' | 'whole';

/**
 * Standing up, the ledger rises from the bottom edge: folded away, open (the
 * lower part of the window) or whole, up to the session's header. Its grip on
 * the seam opens or folds it with a tap, and a drag moves it a step. What it
 * leaves for the stage stops at the open height: whole, it covers the timer
 * instead of squeezing it. Folded content is unmounted once the motion ends.
 */
function Rise({
  folded,
  onFold,
  children,
}: {
  /** Folded by choice (saved) or by zen mode. */
  folded: boolean;
  onFold: (folded: boolean) => void;
  children: ReactNode;
}) {
  const { t: translate } = useTranslation();
  const { rt: runtime } = useUnistyles();
  const focused = useFocusMode((store) => store.active);
  const zen = useZen((store) => store.active);
  const reduceMotion = useReducedMotion();
  // In memory only: the whole column is a look at more, not a way to keep the desk.
  const [whole, setWhole] = useState(false);
  const place: RisePlace = folded ? 'folded' : whole ? 'whole' : 'open';
  const [room, setRoom] = useState(0);
  const openHeight = Math.round(room * UPRIGHT_SHARE);
  const wholeHeight = Math.max(openHeight, room - runtime.insets.top - COVERED_TOP);
  const target = place === 'folded' ? 0 : place === 'whole' ? wholeHeight : openHeight;

  const [mounted, setMounted] = useState(!folded);
  if (!folded && !mounted) setMounted(true);

  const height = useSharedValue(target);
  const visible = useSharedValue(focused ? 0 : 1);
  const placed = useRef(false);
  useEffect(() => {
    if (room === 0) return;
    // The first height (the window measured) is placed, not animated.
    if (!placed.current) {
      placed.current = true;
      height.set(target);
      return;
    }
    height.set(
      withTiming(target, { duration: motion.enter, easing: FOLD_EASING }, (finished) => {
        if (finished && target === 0) scheduleOnRN(setMounted, false);
      }),
    );
  }, [room, target, height]);
  useEffect(() => {
    visible.set(
      withTiming(focused ? 0 : 1, {
        duration: focused ? motion.base : motion.enter,
        easing: focused ? Easing.in(Easing.cubic) : FOLD_EASING,
        ...fading,
      }),
    );
  }, [focused, visible]);

  // The stage gives up no more than the open height.
  // Folded, it still keeps the stage off the home indicator.
  const bottom = runtime.insets.bottom;
  const spacerStyle = useAnimatedStyle(() => ({
    height: Math.max(bottom, Math.min(height.get(), openHeight)),
  }));
  const columnStyle = useAnimatedStyle(() => ({ height: height.get() }));
  const contentStyle = useAnimatedStyle(() => ({
    opacity: visible.get(),
    transform: [{ translateY: (1 - visible.get()) * (reduceMotion ? 0 : RECEDE) }],
  }));
  // On the seam; folded, a little above the bottom edge (and the home indicator).
  const lowest = room - runtime.insets.bottom - GRIP_WIDTH;
  const gripStyle = useAnimatedStyle(() => ({
    top: Math.min(room - height.get() - GRIP_WIDTH / 2, lowest),
    opacity: visible.get(),
  }));

  const moveTo = (next: RisePlace) => {
    setWhole(next === 'whole');
    if ((next === 'folded') !== folded) onFold(next === 'folded');
  };
  const tap = () => moveTo(place === 'open' ? 'folded' : 'open');
  const drag = (distance: number) => {
    if (distance < -DRAG_STEP) moveTo(place === 'folded' ? 'open' : 'whole');
    else if (distance > DRAG_STEP) moveTo(place === 'whole' ? 'open' : 'folded');
  };
  const pan = usePanGesture({
    activeOffsetY: [-8, 8],
    onDeactivate: (event) => {
      'worklet';
      scheduleOnRN(drag, event.translationY);
    },
  });
  const press = useTapGesture({
    onActivate: () => {
      'worklet';
      scheduleOnRN(tap);
    },
  });
  const gesture = useExclusiveGestures(pan, press);

  return (
    <>
      <Animated.View style={spacerStyle} />
      <View
        style={styles.riseRoom}
        pointerEvents="box-none"
        onLayout={(event) => setRoom(Math.round(event.nativeEvent.layout.height))}
      >
        <Animated.View
          style={[styles.rise, columnStyle]}
          pointerEvents={place !== 'folded' && !focused ? 'auto' : 'none'}
        >
          {mounted ? (
            <Animated.View
              style={[
                styles.riseContent(place === 'whole' ? wholeHeight : openHeight),
                contentStyle,
              ]}
            >
              {children}
            </Animated.View>
          ) : null}
        </Animated.View>
        <Animated.View
          style={[styles.seamGrip(zen), gripStyle]}
          pointerEvents={focused || zen ? 'none' : 'box-none'}
        >
          <GestureDetector gesture={gesture}>
            <View
              style={styles.seamTarget}
              accessible
              accessibilityRole="button"
              accessibilityLabel={translate(folded ? 'desk.showLedger' : 'desk.hideLedger')}
              accessibilityState={{ expanded: !folded }}
              onAccessibilityTap={tap}
            >
              <View style={styles.seamKnob} />
            </View>
          </GestureDetector>
        </Animated.View>
      </View>
    </>
  );
}

/**
 * A side column that folds into the edge of the window: its width shrinks to
 * nothing while the content, kept at full width, slides out with it and fades.
 * Folded content is unmounted once the motion ends, so it can't take keyboard
 * focus or render in the background.
 */
function Fold({
  open,
  width,
  edge,
  children,
}: {
  open: boolean;
  width: number;
  edge: 'left' | 'right';
  children: ReactNode;
}) {
  const focused = useFocusMode((store) => store.active);
  const reduceMotion = useReducedMotion();
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  // The first value is placed directly: an animation that starts as the view
  // mounts may not run on web.
  const progress = useSharedValue(open ? 1 : 0);
  const visible = useSharedValue(focused ? 0 : 1);
  useEffect(() => {
    progress.set(
      withTiming(open ? 1 : 0, { duration: motion.enter, easing: FOLD_EASING }, (finished) => {
        if (finished && !open) scheduleOnRN(setMounted, false);
      }),
    );
  }, [open, progress]);
  useEffect(() => {
    // Leaving is quick (the solve is starting); coming back is unhurried.
    visible.set(
      withTiming(focused ? 0 : 1, {
        duration: focused ? motion.base : motion.enter,
        easing: focused ? Easing.in(Easing.cubic) : FOLD_EASING,
        ...fading,
      }),
    );
  }, [focused, visible]);

  const foldStyle = useAnimatedStyle(() => ({ width: progress.get() * width }));
  // While timing the column steps back toward the window's edge as it fades,
  // so the desk clears around the number instead of just dimming.
  const contentStyle = useAnimatedStyle(() => ({
    opacity: visible.get() * progress.get(),
    transform: [
      {
        translateX: (1 - visible.get()) * (edge === 'left' ? -1 : 1) * (reduceMotion ? 0 : RECEDE),
      },
    ],
  }));

  return (
    <Animated.View
      style={[styles.fold(edge), foldStyle]}
      pointerEvents={open && !focused ? 'auto' : 'none'}
    >
      {mounted ? (
        <Animated.View style={[styles.foldContent(width), contentStyle]}>{children}</Animated.View>
      ) : null}
    </Animated.View>
  );
}

/**
 * The hinge of a side column, on the hairline between it and the stage (or
 * at the window's edge once folded). At rest it's a short graphite pill on the
 * line; hovered or focused it opens into a tab with a chevron pointing where
 * the column will go, and the action with its key beside it.
 */
function FoldGrip({
  side,
  open,
  label,
  shortcut,
  onPress,
}: {
  side: 'left' | 'right';
  open: boolean;
  label: string;
  shortcut: string;
  onPress: () => void;
}) {
  const timing = useFocusMode((store) => store.active);
  const zen = useZen((store) => store.active);
  const focused = timing || zen;
  const visible = useSharedValue(focused ? 0 : 1);
  useEffect(() => {
    visible.set(withTiming(focused ? 0 : 1, { duration: motion.base, ...fading }));
  }, [focused, visible]);
  const fadeStyle = useAnimatedStyle(() => ({ opacity: visible.get() }));
  // Folding the left column moves it left; bringing it back, right.
  const pointsLeft = (side === 'left') === open;
  // The tab and its label answer the pointer and keyboard focus.
  const tooltip = useTooltipTrigger();
  const active = tooltip.shown;

  return (
    <Animated.View
      style={[styles.grip(side, open, zen), fadeStyle]}
      pointerEvents={focused ? 'none' : 'box-none'}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        onPress={() => {
          // The grip moves with the column: let the next hover open it again.
          tooltip.hide();
          onPress();
        }}
        {...tooltip.handlers}
        style={styles.gripTarget}
      >
        <View style={styles.knob(active)}>
          <View style={styles.chevron(pointsLeft, active)}>
            <Icon name="chevron" size={14} active />
          </View>
        </View>
        {/* Toward the stage, never over the column it folds. */}
        <Tooltip
          label={label}
          keys={[shortcut]}
          shown={active}
          placement={side === 'left' ? 'right' : 'left'}
        />
      </Pressable>
    </Animated.View>
  );
}

/**
 * Desk keys, unless typing, timing or turned off: the keys marked `<` and `>`
 * (comma and period, no Shift needed) fold the shelf and the ledger. Matched by
 * physical key, so they work on any layout that prints the arrows there (US,
 * ABNT2).
 */
function useDeskShortcuts(hasShelf: boolean) {
  const screenFocused = useIsFocused();
  useEffect(() => {
    if (!screenFocused || Platform.OS !== 'web') return;
    const down = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat || hasLayer()) return;
      // Taken already: the key that stopped a solve, say.
      if (event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)))
        return;
      if (useFocusMode.getState().active || useZen.getState().active) return;
      const preferences = usePreferences.getState();
      if (!preferences.keyboardShortcuts) return;
      if (event.code === 'Comma' && hasShelf) {
        preferences.setShelfCollapsed(!preferences.shelfCollapsed);
      } else if (event.code === 'Period') {
        preferences.setLedgerCollapsed(!preferences.ledgerCollapsed);
      } else {
        return;
      }
      event.preventDefault();
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [screenFocused, hasShelf]);
}

/**
 * Escape leaves the Training tab for the timer, as the shelf's sessions do, or a case
 * for the list. It always works, like Escape anywhere, but not through a sheet or a
 * menu over it.
 */
function useLeaveTraining(training: boolean, inCase: boolean) {
  const screenFocused = useIsFocused();
  useEffect(() => {
    if (!training || !screenFocused || Platform.OS !== 'web') return;
    const down = (event: KeyboardEvent) => {
      // A menu that closes with the key takes it (preventDefault), and by now it
      // may no longer count as a layer: React closed it in between.
      if (event.key !== 'Escape' || event.repeat || event.defaultPrevented || hasLayer()) return;
      event.preventDefault();
      router.navigate(inCase ? '/practice' : '/');
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [training, inCase, screenFocused]);
}

const styles = StyleSheet.create((theme, runtime) => ({
  desk: (upright: boolean) => ({
    flex: 1,
    flexDirection: upright ? 'column' : 'row',
    backgroundColor: theme.colors.paper,
  }),
  // The content stays anchored to the stage side, so it slides out toward
  // the window's edge as the column narrows.
  fold: (edge: 'left' | 'right') => ({
    overflow: 'hidden',
    alignItems: edge === 'left' ? 'flex-end' : 'flex-start',
  }),
  foldContent: (width: number) => ({ width, flex: 1 }),
  // The columns run under the status bar; what's in them starts below it.
  // (No insets on the web.)
  shelf: {
    flex: 1,
    paddingTop: runtime.insets.top,
    paddingBottom: runtime.insets.bottom,
    borderRightWidth: 1,
    borderRightColor: theme.colors.rule,
  },
  // Above the ledger, so the grips can straddle its seam. Standing up, the
  // spacer under it keeps it off the bottom.
  stage: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
    zIndex: 1,
    paddingTop: runtime.insets.top,
  },
  ledger: (upright: boolean) => ({
    flex: 1,
    paddingTop: upright ? 0 : runtime.insets.top,
    paddingBottom: runtime.insets.bottom,
    borderLeftWidth: upright ? 0 : 1,
    borderTopWidth: upright ? 1 : 0,
    borderColor: theme.colors.rule,
  }),
  // Standing up, what's in it has the edges of the stage above: the same
  // width and, with the panels' own margin, the same margin.
  ledgerColumn: (upright: boolean) => ({
    flex: 1,
    width: '100%',
    maxWidth: upright ? stageContentWidth : undefined,
    alignSelf: 'center',
    paddingHorizontal: upright ? theme.space.xxl - theme.space.lg : 0,
  }),
  ledgerTabs: {
    paddingHorizontal: theme.space.lg,
    paddingTop: theme.space.xl,
    // Segmented carries its own bottom margin.
    marginBottom: -theme.space.md,
  },
  ledgerBody: { flex: 1 },
  // Standing up: the whole window, to measure it and to hold the rising
  // column over the stage.
  riseRoom: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 2,
  },
  // Anchored to its top edge: the content slides down with it as it folds.
  rise: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
    backgroundColor: theme.colors.paper,
  },
  riseContent: (height: number) => ({ height }),
  seamGrip: (zen: boolean) => ({
    position: 'absolute',
    left: '50%',
    marginLeft: -GRIP_HEIGHT / 2,
    width: GRIP_HEIGHT,
    height: GRIP_WIDTH,
    _web: away(zen),
  }),
  seamTarget: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  // Graphite: the line's own color would hide it in the line.
  seamKnob: {
    width: 40,
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: theme.colors.graphite,
  },
  // Centered on the seam while the column is open; a few pixels in from the
  // window's edge once it's folded.
  grip: (side: 'left' | 'right', open: boolean, zen: boolean) => ({
    position: 'absolute',
    top: '50%',
    marginTop: -GRIP_HEIGHT / 2,
    [side]: open ? -GRIP_WIDTH / 2 : 0,
    width: GRIP_WIDTH,
    height: GRIP_HEIGHT,
    zIndex: 2,
    _web: away(zen),
  }),
  gripTarget: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    _web: { cursor: 'pointer', outlineOffset: -2 },
  },
  knob: (active: boolean) => ({
    width: active ? 20 : 4,
    height: active ? 44 : 40,
    borderRadius: radius.pill,
    borderWidth: active ? 1 : 0,
    borderColor: theme.colors.rule,
    // Graphite at rest: the line's own color would hide it in the line.
    backgroundColor: active ? theme.colors.surface : theme.colors.graphite,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    _web: {
      transitionProperty: 'width, height, background-color, border-width',
      transitionDuration: `${GRIP_MOTION_MS}ms`,
      transitionTimingFunction: GRIP_EASING,
    },
  }),
  chevron: (pointsLeft: boolean, active: boolean) => ({
    opacity: active ? 1 : 0,
    transform: [{ scaleX: pointsLeft ? -1 : 1 }],
    _web: {
      transitionProperty: 'opacity',
      transitionDuration: `${GRIP_MOTION_MS}ms`,
      transitionTimingFunction: GRIP_EASING,
    },
  }),
}));
