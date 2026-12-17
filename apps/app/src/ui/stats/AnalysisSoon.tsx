import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { Card } from '../components/Card';
import { Mark } from '../components/Mark';
import { Text } from '../components/Text';

/**
 * Says the analysis of solves is coming, over the numbers it will read. Only
 * words and the mark: nothing to press, nothing asked of the network. The
 * analysis itself will be a view of its own beside the averages and the
 * stages, and this goes away then.
 */
export function AnalysisSoon() {
  const { t: translate } = useTranslation();
  return (
    <View style={styles.block}>
      <Card>
        <View style={styles.title}>
          <Mark size={22} />
          <View style={styles.words}>
            <Text variant="bodyStrong" accessibilityRole="header">
              {translate('analysis.title')}
            </Text>
            <Text variant="caption" tone="graphite">
              {translate('analysis.soon')}
            </Text>
          </View>
        </View>
        <Text variant="body" tone="graphite" style={styles.summary}>
          {translate('analysis.summary')}
        </Text>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  // The space above is on a view of its own: the card has its style already.
  block: { marginTop: theme.space.xl },
  title: { flexDirection: 'row', alignItems: 'center', gap: theme.space.md },
  words: { flex: 1, minWidth: 0 },
  // A line that can be read, however wide the block gets.
  summary: { maxWidth: 520 },
}));
