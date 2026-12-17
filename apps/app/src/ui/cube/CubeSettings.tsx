import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { usePreferences } from '@/state/preferences';
import { Segmented } from '@/ui/components/Segmented';
import { Switch } from '@/ui/components/Switch';
import { Text } from '@/ui/components/Text';

/** How a solve with the smart cube goes: the Bluetooth screen shows it while a cube is connected. */
export function CubeSettings() {
  const { t: translate } = useTranslation();
  const preferences = usePreferences();
  return (
    <View>
      <Text variant="title" accessibilityRole="header" style={styles.title}>
        {translate('settings.cube')}
      </Text>
      <Segmented
        title={translate('settings.cubeStart')}
        segments={[
          { value: 'turn', label: translate('settings.cubeStartTurn') },
          { value: 'hold', label: translate('settings.cubeStartHold') },
        ]}
        value={preferences.cubeStart}
        onChange={preferences.setCubeStart}
      />
      <Segmented
        title={translate('settings.cubePlace')}
        segments={[
          { value: 'stage', label: translate('settings.cubePlaceStage') },
          { value: 'corner', label: translate('settings.cubePlaceCorner') },
        ]}
        value={preferences.cubePlace}
        onChange={preferences.setCubePlace}
      />
      <View>
        <Segmented
          title={translate('settings.cubeWhileSolving')}
          segments={[
            { value: 'shown', label: translate('settings.runningTimeShown') },
            { value: 'hidden', label: translate('settings.runningTimeHidden') },
          ]}
          value={preferences.cubeWhileSolving ? 'shown' : 'hidden'}
          onChange={(value) => preferences.setCubeWhileSolving(value === 'shown')}
        />
        <Text variant="caption" tone="graphite" style={styles.note}>
          {translate('settings.cubeWhileSolvingNote')}
        </Text>
      </View>
      <View style={styles.switch}>
        <Switch
          label={translate('settings.cubeGyroscope')}
          value={preferences.cubeGyroscope}
          onChange={preferences.setCubeGyroscope}
        />
        <Text variant="caption" tone="graphite">
          {translate('settings.cubeGyroscopeNote')}
        </Text>
      </View>
      <View style={styles.skips}>
        <Switch
          label={translate('settings.cubeSkips')}
          value={preferences.cubeSkips}
          onChange={preferences.setCubeSkips}
        />
        <View style={styles.skipsNote}>
          <Text variant="caption" tone="graphite" style={styles.skipsText}>
            {translate('settings.cubeSkipsNote')}
          </Text>
          <View style={styles.turns} aria-hidden>
            {['U', "U'"].map((move) => (
              <View key={move} style={styles.turn}>
                <Text variant="caption" style={styles.turnText}>
                  {move}
                </Text>
              </View>
            ))}
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  title: { marginTop: theme.space.sm, marginBottom: theme.space.lg },
  note: { marginTop: -theme.space.lg, marginBottom: theme.space.xl },
  switch: { marginTop: -theme.space.sm, marginBottom: theme.space.lg },
  skipsNote: { flexDirection: 'row', alignItems: 'center', gap: theme.space.md },
  skipsText: { flex: 1 },
  turns: { flexDirection: 'row', gap: theme.space.xs },
  turn: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 6,
    backgroundColor: theme.colors.wash,
  },
  turnText: { fontFamily: theme.fonts.semibold },
  skips: { marginTop: -theme.space.sm, marginBottom: theme.space.xxl },
}));
