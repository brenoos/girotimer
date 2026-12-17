import { useTranslation } from 'react-i18next';
import { View, type DimensionValue } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { formatAverage, type Precision } from '@/core/format/time';
import type { Summary } from '@/core/stats/stages';

import { Text } from '../components/Text';
import { StageHeading } from './StageHeading';
import { StageLegend } from './StageLegend';
import { stepName } from './stageText';

const share = (part: number): DimensionValue => `${part * 100}%`;

/**
 * The seven steps on one scale: a thin line is the mean time looking before
 * its first turn, a block the mean time turning.
 */
export function StageSteps({ summary, precision }: { summary: Summary; precision: Precision }) {
  const { t: translate } = useTranslation();
  const longest = Math.max(
    1,
    ...summary.steps.map(({ recognition, execution }) => recognition + execution),
  );
  const rows = summary.steps.map(({ step, recognition, execution }) => ({
    step,
    name: stepName(translate, step),
    recognition,
    execution,
    total: formatAverage(recognition + execution, precision),
  }));
  const totalWidth = Math.max(48, Math.max(...rows.map(({ total }) => total.length)) * 10);

  return (
    <View style={styles.section}>
      <StageHeading
        title={translate('stages.pauseAndTurns')}
        detail={translate('stages.pausesShare', {
          value: formatAverage(summary.pauses, precision),
          share: summary.pausePercentage,
        })}
      />
      <View style={styles.rows}>
        {rows.map(({ step, name, recognition, execution, total }) => (
          <View
            key={step}
            style={styles.row}
            accessible
            accessibilityRole="image"
            accessibilityLabel={translate('stages.step', {
              step: name,
              recognition: formatAverage(recognition, precision),
              execution: formatAverage(execution, precision),
            })}
          >
            <Text variant="caption" tone="graphite" numberOfLines={1} style={styles.name}>
              {name}
            </Text>
            <View style={styles.track}>
              <View style={styles.pause(share(recognition / longest))} />
              <View style={styles.turns(share(recognition / longest), share(execution / longest))}>
                <View style={styles.block(recognition > 0)} />
              </View>
            </View>
            <Text variant="bodyStrong" tabular numberOfLines={1} style={styles.total(totalWidth)}>
              {total}
            </Text>
          </View>
        ))}
      </View>
      <StageLegend
        items={[
          { mark: 'pause', label: translate('stages.recognize') },
          { mark: 'turns', label: translate('stages.execute') },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: { marginTop: 40 },
  rows: { marginTop: theme.space.sm },
  row: { flexDirection: 'row', alignItems: 'center', height: 36 },
  name: { width: 56 },
  track: { flex: 1, height: 12, marginRight: theme.space.md },
  pause: (width: DimensionValue) => ({
    position: 'absolute',
    left: 0,
    top: 5,
    width,
    height: 2,
    borderRadius: 1,
    backgroundColor: theme.colors.graphite,
  }),
  turns: (left: DimensionValue, width: DimensionValue) => ({
    position: 'absolute',
    left,
    width,
    top: 0,
    height: 12,
  }),
  // After the line, a breath; what it takes comes out of the block.
  block: (afterPause: boolean) => ({
    flex: 1,
    marginLeft: afterPause ? 2 : 0,
    borderRadius: 3,
    backgroundColor: theme.colors.ink,
  }),
  total: (width: number) => ({ width, textAlign: 'right' }),
}));
