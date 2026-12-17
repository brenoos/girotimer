import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { formatDuration, type Precision } from '@/core/format/time';
import { figuresOf } from '@/core/replay/reconstruction';
import type { Replay } from '@/core/replay/timeline';

import { Text } from '../components/Text';
import { labeled } from '../labeled';

/** The numbers of the whole solve. Without steps, pauses aren't known and aren't shown. */
export function Figures({ replay, precision }: { replay: Replay; precision: Precision }) {
  const { t: translate } = useTranslation();
  const { turns, rate, pauses, pausePercentage } = figuresOf(replay);
  const figures = [
    { name: translate('replay.turns'), value: String(turns) },
    { name: translate('replay.rate'), value: rate === null ? '–' : rate.toFixed(2) },
  ];
  if (pauses !== null) {
    figures.push(
      { name: translate('replay.pauses'), value: formatDuration(pauses, precision) },
      {
        name: translate('replay.paused'),
        value: pausePercentage === null ? '–' : `${pausePercentage}%`,
      },
    );
  }
  return (
    <View style={styles.row(pauses !== null)}>
      {figures.map(({ name, value }) => (
        <View key={name} accessible {...labeled} accessibilityLabel={`${name}, ${value}`}>
          <Text variant="caption" tone="graphite">
            {name}
          </Text>
          <Text tabular style={styles.value}>
            {value}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: (four: boolean) => ({
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: four ? 'space-between' : 'flex-start',
    columnGap: four ? theme.space.md : theme.space.xxl,
    rowGap: theme.space.sm,
    marginTop: theme.space.xl,
  }),
  value: { fontFamily: theme.fonts.semibold, fontSize: 22, lineHeight: 28 },
}));
