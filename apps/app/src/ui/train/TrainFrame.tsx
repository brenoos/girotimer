import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, ScrollView, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { StyleSheet } from 'react-native-unistyles';

import type { RunResult } from '@/core/drills/plan';
import { formatDuration } from '@/core/format/time';
import { useFocusMode } from '@/state/focus';
import { usePreferences } from '@/state/preferences';
import { useZen } from '@/state/zen';

import { Button } from '../components/Button';
import { Text } from '../components/Text';
import { labeled } from '../labeled';
import { UndoNotice } from '../components/UndoNotice';
import { ZEN_BUTTON_SIZE, ZEN_GLYPH_SIZE, ZenButton } from '../components/ZenButton';
import { useDeskShape, useHasShelf } from '../desk/shape';
import { away, fading } from '../fade';
import { motion } from '../tokens';
import { SessionsView } from '../views/SessionsView';
import { CasePicture } from './CasePicture';

const SHELF_WIDTH = 256;
const PANEL_WIDTH = 384;

/**
 * Wide web and tablets lying down: the training is a desk too, the timer's
 * stage with what was made beside it. A tablet standing up has the phone's page.
 */
export function useOnDesk(): boolean {
  return useDeskShape() === 'wide';
}

/**
 * The page of a training: what is being trained, how far it is and the way out, over
 * whatever step it's in. On the desk the way out is in the column on the right, with
 * what was made, and the sessions stay on the left. While a time is made by hand only
 * the number is left.
 */
export function TrainFrame({
  heading,
  deskHeading,
  progress = null,
  results = [],
  timing = false,
  quiet = false,
  closeLabel,
  onClose,
  children,
}: {
  heading: string;
  deskHeading: string;
  progress?: { number: number; count: number } | null;
  results?: readonly RunResult[];
  /** There is a timer on the page: zen mode makes sense. */
  timing?: boolean;
  /** While timing, the header leaves too. */
  quiet?: boolean;
  /** For a step inside another, which it goes back to. */
  closeLabel?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t: translate } = useTranslation();
  const desk = useOnDesk();
  const hasShelf = useHasShelf();
  const shelfCollapsed = usePreferences((store) => store.shelfCollapsed);
  const zen = useZen((store) => store.active) && desk && timing;
  const close = <Button label={closeLabel ?? translate('training.end')} onPress={onClose} />;
  const title = (
    <View style={styles.heading}>
      <Text variant="bodyStrong" accessibilityRole="header" numberOfLines={1}>
        {desk ? deskHeading : heading}
      </Text>
      {progress ? (
        <Text tone="graphite" tabular>
          {translate('training.progress', progress)}
        </Text>
      ) : null}
    </View>
  );

  if (!desk) {
    return (
      <View style={styles.page}>
        <Away hidden={quiet} zen={false} style={styles.header}>
          {title}
          {close}
        </Away>
        <View style={styles.body}>{children}</View>
        {/* Over a native modal the app's own bar doesn't show. */}
        {Platform.OS === 'web' ? null : <UndoNotice />}
      </View>
    );
  }
  return (
    <View style={styles.desk}>
      {hasShelf && !shelfCollapsed && !zen ? (
        <Away hidden zen={false} style={styles.shelf}>
          <SessionsView layout="shelf" />
        </Away>
      ) : null}
      <View style={styles.stage}>
        <Away hidden={quiet} zen={zen} style={styles.stageHeader(zen)}>
          {title}
        </Away>
        {timing ? (
          <Away hidden={quiet} zen={false} style={styles.zen}>
            <ZenButton />
          </Away>
        ) : null}
        <View style={styles.body}>{children}</View>
      </View>
      {zen ? null : (
        <Away hidden zen={false} style={styles.panel}>
          <View style={styles.panelHeader}>
            <Text variant="title" accessibilityRole="header">
              {translate('training.title')}
            </Text>
            {close}
          </View>
          <ScrollView>
            {results
              .map((result, index) => <Made key={result.key} result={result} number={index + 1} />)
              .reverse()}
          </ScrollView>
        </Away>
      )}
    </View>
  );
}

/** Something that leaves the screen while a time is made, and in zen mode. */
function Away({
  hidden,
  zen,
  style,
  children,
}: {
  /** Whether it leaves while timing. */
  hidden: boolean;
  zen: boolean;
  style: object;
  children: ReactNode;
}) {
  const timing = useFocusMode((store) => store.active);
  const gone = zen || (hidden && timing);
  const visible = useSharedValue(gone ? 0 : 1);
  useEffect(() => {
    visible.set(withTiming(gone ? 0 : 1, { duration: motion.base, ...fading }));
  }, [gone, visible]);
  const visibleStyle = useAnimatedStyle(() => ({ opacity: visible.get() }));
  return (
    <Animated.View style={[style, visibleStyle]} pointerEvents={gone ? 'none' : 'auto'}>
      {children}
    </Animated.View>
  );
}

/**
 * One of the tries of this training. Without a case it's named by its number among
 * those that stayed: a try made again stays in the same place of the plan.
 */
function Made({ result, number }: { result: RunResult; number: number }) {
  const precision = usePreferences((store) => store.precision);
  const { t: translate } = useTranslation();
  const name = result.case ?? translate('training.try', { number });
  const time = formatDuration(result.timeMs, precision);
  return (
    <View style={styles.made} accessible {...labeled} accessibilityLabel={`${name}, ${time}`}>
      {result.case ? <CasePicture name={result.case} size={44} /> : null}
      <Text style={styles.madeName}>{name}</Text>
      <Text tabular tone={result.best ? 'good' : 'ink'} style={styles.madeTime}>
        {time}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme, runtime) => ({
  page: {
    flex: 1,
    backgroundColor: theme.colors.paper,
    paddingTop: runtime.insets.top + theme.space.lg,
    paddingBottom: runtime.insets.bottom,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.space.md,
    height: 44,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    paddingLeft: theme.space.xl,
    paddingRight: theme.space.lg,
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: theme.space.sm,
    flexShrink: 1,
  },
  body: { flex: 1, minHeight: 0 },
  desk: { flex: 1, flexDirection: 'row', backgroundColor: theme.colors.paper },
  // The columns run under the status bar (no insets on the web).
  shelf: {
    width: SHELF_WIDTH,
    paddingTop: runtime.insets.top,
    paddingBottom: runtime.insets.bottom,
    borderRightWidth: 1,
    borderRightColor: theme.colors.rule,
  },
  stage: { flex: 1, minWidth: 0, paddingBottom: runtime.insets.bottom },
  stageHeader: (zen: boolean) => ({
    marginTop: runtime.insets.top,
    paddingTop: 36,
    paddingHorizontal: theme.space.xxl,
    height: 66,
    _web: away(zen),
  }),
  // In the corner, as on the timer's stage.
  zen: {
    position: 'absolute',
    zIndex: 1,
    top: runtime.insets.top + theme.space.xxl + (24 - ZEN_BUTTON_SIZE) / 2,
    right: theme.space.xl - (ZEN_BUTTON_SIZE - ZEN_GLYPH_SIZE) / 2,
  },
  panel: {
    width: PANEL_WIDTH,
    paddingTop: runtime.insets.top + theme.space.xl,
    paddingBottom: runtime.insets.bottom,
    paddingHorizontal: theme.space.lg,
    borderLeftWidth: 1,
    borderLeftColor: theme.colors.rule,
  },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    marginBottom: theme.space.sm,
  },
  made: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.lg,
    minHeight: 64,
    borderTopWidth: 1,
    borderTopColor: theme.colors.rule,
  },
  madeName: { flex: 1 },
  madeTime: {
    fontFamily: theme.fonts.semibold,
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.4,
  },
}));
