import { useTranslation } from 'react-i18next';
import { View, type DimensionValue } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { formatDuration, type Precision } from '@/core/format/time';
import type { StageSummary } from '@/core/stats/stages';
import { placeSpreads } from '@/core/stats/stagesChart';

import { Text } from '../components/Text';
import { StageHeading } from './StageHeading';

const share = (part: number): DimensionValue => `${part * 100}%`;
/** A caption's digit; times have points and colons too, so it's enough. */
const CAPTION_DIGIT = 7;

/**
 * How much each stage strays from its own median, all on one scale: the line
 * is from the fastest tenth to the slowest, the block the half in the middle.
 */
export function StageSpreads({
  stages,
  precision,
}: {
  stages: readonly StageSummary[];
  precision: Precision;
}) {
  const { t: translate } = useTranslation();
  const places = placeSpreads(stages.map(({ spread }) => spread));
  const rows = stages.map(({ stage, spread }, index) => {
    const name = translate(`cube.stages.${stage}`);
    const times = spread && {
      low: formatDuration(spread.low, precision),
      high: formatDuration(spread.high, precision),
      median: formatDuration(spread.median, precision),
    };
    return {
      stage,
      name,
      place: places[index] ?? null,
      range: times ? translate('stages.spread', times) : '–',
      label: times
        ? translate('stages.spreadOf', { stage: name, ...times })
        : translate('stages.spreadNone', { stage: name }),
    };
  });
  const rangeWidth = Math.max(
    84,
    Math.max(...rows.map(({ range }) => range.length)) * CAPTION_DIGIT,
  );

  return (
    <View style={styles.section}>
      <StageHeading title={translate('stages.regularity')} />
      <Text variant="caption" tone="graphite">
        {translate('stages.regularityHint')}
      </Text>
      <View style={styles.rows}>
        {rows.map(({ stage, name, place, range, label }) => (
          <View
            key={stage}
            style={styles.row}
            accessible
            accessibilityRole="image"
            accessibilityLabel={label}
          >
            <Text variant="caption" tone="graphite" numberOfLines={1} style={styles.name}>
              {name}
            </Text>
            <View style={styles.track}>
              {place ? (
                <>
                  <View style={styles.line(share(place.low), share(place.high - place.low))} />
                  <View
                    style={styles.block(share(place.lower), share(place.upper - place.lower))}
                  />
                  <View style={styles.median} />
                </>
              ) : null}
            </View>
            <Text
              variant="caption"
              tone="graphite"
              tabular
              numberOfLines={1}
              style={styles.range(rangeWidth)}
            >
              {range}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: { marginTop: 40 },
  rows: { marginTop: theme.space.sm },
  row: { flexDirection: 'row', alignItems: 'center', height: 36 },
  name: { width: 56 },
  track: { flex: 1, height: 12, marginRight: theme.space.md },
  line: (left: DimensionValue, width: DimensionValue) => ({
    position: 'absolute',
    left,
    width,
    top: 5,
    height: 2,
    borderRadius: 1,
    backgroundColor: theme.colors.graphite,
  }),
  block: (left: DimensionValue, width: DimensionValue) => ({
    position: 'absolute',
    left,
    width,
    minWidth: 4,
    top: 0,
    height: 12,
    borderRadius: 3,
    backgroundColor: theme.colors.ink,
  }),
  // Every median is in the middle.
  median: {
    position: 'absolute',
    left: '50%',
    marginLeft: -1,
    width: 2,
    top: 0,
    height: 12,
    backgroundColor: theme.colors.paper,
  },
  range: (width: number) => ({ width, textAlign: 'right' }),
}));
