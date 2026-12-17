import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Line, Rect } from 'react-native-svg';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';

import { formatDuration, type Precision } from '@/core/format/time';
import type { Bin } from '@/core/stats/series';

import { Text } from '../components/Text';

const HEIGHT = 120;
const GAP = 4;

/**
 * How solve times spread: one translucent graphite bar per time range, and a
 * line in the session color at the exact median (which can fall between
 * solves, so it is marked by position rather than by a bar).
 */
export function DistributionChart({
  bins,
  median,
  precision,
}: {
  bins: readonly Bin[];
  median: number | null;
  precision: Precision;
}) {
  const { theme } = useUnistyles();
  const [width, setWidth] = useState(0);
  if (bins.length === 0) return null;

  const peak = Math.max(...bins.map((bin) => bin.count), 1);
  const barWidth = width > 0 ? (width - GAP * (bins.length - 1)) / bins.length : 0;
  const low = bins[0]!.from;
  const high = bins[bins.length - 1]!.to;
  const medianX =
    median === null || high === low
      ? null
      : Math.min(width - 1, Math.max(1, ((median - low) / (high - low)) * width));

  return (
    <View>
      <View style={styles.plot} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
        {width > 0 ? (
          <Svg width={width} height={HEIGHT}>
            {bins.map((bin, index) => {
              const barHeight = bin.count === 0 ? 0 : Math.max(3, (bin.count / peak) * HEIGHT);
              return (
                <Rect
                  key={index}
                  x={index * (barWidth + GAP)}
                  y={HEIGHT - barHeight}
                  width={barWidth}
                  height={barHeight}
                  rx={Math.min(4, barWidth / 2)}
                  fill={theme.colors.graphite}
                  fillOpacity={0.3}
                />
              );
            })}
            {medianX !== null ? (
              <Line
                x1={medianX}
                x2={medianX}
                y1={0}
                y2={HEIGHT}
                stroke={theme.stickers.blue.line}
                strokeWidth={2}
                strokeLinecap="round"
              />
            ) : null}
          </Svg>
        ) : null}
      </View>
      <View style={styles.ticks}>
        <Text variant="caption" tone="graphite" tabular>
          {formatDuration(bins[0]!.from, precision)}
        </Text>
        <Text variant="caption" tone="graphite" tabular>
          {formatDuration(bins[bins.length - 1]!.to, precision)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  plot: { height: HEIGHT },
  ticks: { flexDirection: 'row', justifyContent: 'space-between', marginTop: theme.space.xs },
}));
