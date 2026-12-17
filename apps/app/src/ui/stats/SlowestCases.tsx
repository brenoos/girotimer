import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { formatAverage, type Precision } from '@/core/format/time';
import type { CaseSummary } from '@/core/stats/stages';

import { Text } from '../components/Text';
import { labeled } from '../labeled';
import { CaseDiagram } from '../cube/CaseDiagram';
import { StageHeading } from './StageHeading';

/** The cases of the last layer that take longest, over every solve of the session. */
export function SlowestCases({
  cases,
  count,
  precision,
}: {
  cases: readonly CaseSummary[];
  /** How many solves they come from. */
  count: number;
  precision: Precision;
}) {
  const { t: translate } = useTranslation();
  return (
    <View style={styles.section}>
      <StageHeading
        title={translate('stages.slowest')}
        detail={translate('stages.slowestIn', { count })}
      />
      {cases.map(({ name, count: times, mean: meanMs }, index) => {
        const mean = formatAverage(meanMs, precision);
        return (
          <View
            key={name}
            accessible
            {...labeled}
            accessibilityLabel={translate('stages.case', { name, mean, count: times })}
            style={styles.row(index === 0)}
          >
            <CaseDiagram name={name} size={44} label={null} />
            <Text style={styles.name}>{name}</Text>
            <Text tabular numberOfLines={1} style={styles.mean(mean.length > 7)}>
              {mean}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: { marginTop: 40 },
  row: (first: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.lg,
    minHeight: 64,
    borderTopWidth: first ? 0 : 1,
    borderTopColor: theme.colors.rule,
  }),
  name: { flex: 1 },
  mean: (long: boolean) => ({
    fontFamily: theme.fonts.semibold,
    fontSize: long ? 17 : 22,
    lineHeight: 28,
    letterSpacing: -0.4,
  }),
}));
