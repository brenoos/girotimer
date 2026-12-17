import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { StyleSheet } from 'react-native-unistyles';

import { useTimerSurface, type SurfaceHost } from '@/state/timerSurface';
import { timerTouch } from '@/state/timerTouch';
import { reach } from '@/ui/fade';

/**
 * A clear layer over the whole screen while a solve is under way, so a touch
 * anywhere stops it (see `useTimerSurface`). Nothing is drawn.
 */
export function TimerSurface({ host }: { host: SurfaceHost }) {
  const surface = useTimerSurface((store) => store.surface);
  // Out of the way as soon as the last finger leaves, before React takes it away.
  const reachStyle = useAnimatedStyle(() => reach(timerTouch.underWay.get(), false));
  if (surface?.host !== host) return null;
  return (
    <GestureDetector gesture={surface.gesture}>
      {/* Kept as a view of its own: an empty one is otherwise left out on Android. */}
      <Animated.View style={[styles.surface, reachStyle]} collapsable={false} accessible={false} />
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  surface: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
});
