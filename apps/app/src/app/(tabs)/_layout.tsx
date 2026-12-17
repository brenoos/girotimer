import { Tabs } from 'expo-router/js-tabs';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';

import { useFocusMode } from '@/state/focus';
import { TabBar } from '@/ui/components/TabBar';
import { TimerSurface } from '@/ui/timer/TimerSurface';
import { Desk } from '@/ui/desk/Desk';
import { useDeskShape } from '@/ui/desk/shape';
import { useZenByTurning } from '@/ui/desk/useZenByTurning';

export default function TabsLayout() {
  const { t: translate } = useTranslation();
  // Navigator options take plain values; react-navigation doesn't re-render
  // screens when they change.
  const { theme } = useUnistyles();
  // A small tablet has the tabs standing up and the desk lying down, each with
  // a timer of its own: turned in the middle of a solve, it changes after it.
  const fitting = useDeskShape() !== 'none';
  const timing = useFocusMode((store) => store.active);
  const [onDesk, setOnDesk] = useState(fitting);
  if (onDesk !== fitting && !timing) setOnDesk(fitting);
  useZenByTurning(onDesk === fitting);

  // Wide web and tablets: one desk with everything on screen instead of
  // tabs. The tab routes still decide what the desk's ledger shows.
  if (onDesk) {
    // A tablet is touched: a touch anywhere on the desk stops a solve.
    return Platform.OS === 'web' ? (
      <Desk />
    ) : (
      <>
        <Desk />
        <TimerSurface host="tabs" />
      </>
    );
  }

  return (
    <>
      <Tabs
        tabBar={(tabBarProperties) => <TabBar {...tabBarProperties} />}
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: theme.colors.paper },
        }}
      >
        <Tabs.Screen name="index" options={{ title: translate('tabs.timer') }} />
        <Tabs.Screen name="history" options={{ title: translate('tabs.times') }} />
        <Tabs.Screen name="stats" options={{ title: translate('tabs.stats') }} />
        <Tabs.Screen name="practice" options={{ title: translate('tabs.train') }} />
        {/* Only the desk's: hidden, it is not in the dock, and in front (a link, a
            window that shrank) the navigator goes to the timer. */}
        <Tabs.Screen name="sessions" options={{ href: null }} />
      </Tabs>
      {/* Over the timer and the dock while a solve is under way. */}
      <TimerSurface host="tabs" />
    </>
  );
}
