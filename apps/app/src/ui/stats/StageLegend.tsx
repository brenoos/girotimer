import { View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { Text } from '../components/Text';

/** How a mark is drawn: the mean's line, a solve's, time looking, time turning. */
export type LegendMark = 'mean' | 'solve' | 'pause' | 'turns';

export function StageLegend({ items }: { items: readonly { mark: LegendMark; label: string }[] }) {
  return (
    <View style={styles.legend}>
      {items.map(({ mark, label }) => (
        <View key={mark} style={styles.item}>
          <View style={styles.mark(mark)} />
          <Text variant="caption" tone="graphite">
            {label}
          </Text>
        </View>
      ))}
    </View>
  );
}

const HEIGHTS: Record<LegendMark, number> = { mean: 2, solve: 1, pause: 2, turns: 10 };

const styles = StyleSheet.create((theme) => ({
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: theme.space.lg,
    marginTop: theme.space.sm,
  },
  item: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm - 2 },
  mark: (mark: LegendMark) => ({
    width: 16,
    height: HEIGHTS[mark],
    borderRadius: mark === 'turns' ? 3 : HEIGHTS[mark] / 2,
    backgroundColor:
      mark === 'mean'
        ? theme.stickers.blue.line
        : mark === 'turns'
          ? theme.colors.ink
          : theme.colors.graphite,
  }),
}));
