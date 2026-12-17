import { View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { Text } from '../components/Text';

/** The title of a part of the panel, with what it adds up to at the right (or under it). */
export function StageHeading({
  title,
  detail,
  stacked = false,
}: {
  title: string;
  detail?: string;
  /** The detail goes under: it can get too long for the line. */
  stacked?: boolean;
}) {
  return (
    <View style={styles.heading(stacked)}>
      <Text variant="bodyStrong" accessibilityRole="header">
        {title}
      </Text>
      {detail ? (
        <Text variant="caption" tone="graphite" tabular numberOfLines={stacked ? 1 : undefined}>
          {detail}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  heading: (stacked: boolean) => ({
    flexDirection: stacked ? 'column' : 'row',
    alignItems: stacked ? 'stretch' : 'baseline',
    justifyContent: 'space-between',
    flexWrap: stacked ? 'nowrap' : 'wrap',
    columnGap: theme.space.md,
  }),
}));
