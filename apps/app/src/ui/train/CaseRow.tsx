import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { formatAverage, formatMean } from '@/core/format/time';
import type { Statistics } from '@/core/drills/records';
import { usePreferences } from '@/state/preferences';
import { highlighted, type PressState } from '@/ui/press';

import { Icon } from '../components/Icon';
import { Text } from '../components/Text';
import { CasePicture } from './CasePicture';
import { useDeskShape } from '../desk/shape';

/** A case and what is known of it: how many times, looking and turning, and its mean. */
export function CaseRow({
  name,
  statistics,
  withSplit,
  longest,
  first,
}: {
  name: string;
  statistics: Statistics | null;
  /** The list tells looking from turning, and how many times each was met. */
  withSplit: boolean;
  /** The longest mean of the list: its bar takes all the room. */
  longest: number;
  first: boolean;
}) {
  const { t: translate } = useTranslation();
  // On the desk, lying down or standing up, a case opens in the stage.
  const desk = useDeskShape() !== 'none';
  const precision = usePreferences((store) => store.precision);
  const { recognition = null, execution = null } = statistics ?? {};
  const mean = statistics ? formatMean(statistics.mean, statistics.count, precision) : '–';
  const times =
    withSplit && statistics ? translate('training.timesMet', { count: statistics.count }) : '';
  const known = withSplit && statistics && recognition !== null && execution !== null;
  // The bar is as long as the mean, also when some of its times were made by hand.
  const share = known && longest > 0 ? (statistics.mean / longest) * 100 : 0;
  const looking =
    known && recognition + execution > 0 ? recognition / (recognition + execution) : 0;

  const spoken = [
    name,
    times,
    statistics ? translate('training.meanOf', { mean }) : translate('training.never'),
    known
      ? translate('training.split', {
          recognition: formatAverage(recognition, precision),
          execution: formatAverage(execution, precision),
        })
      : '',
  ];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken.filter(Boolean).join(', ')}
      onPress={() =>
        // On the desk the case takes the middle, the list a step back; elsewhere a sheet.
        desk
          ? router.navigate({ pathname: '/practice', params: { case: name } })
          : router.push({ pathname: '/cases/[name]', params: { name } })
      }
      style={(state: PressState) => styles.row(first, highlighted(state))}
    >
      <CasePicture name={name} size={52} pairSize={60} />
      <View style={styles.about}>
        <View style={styles.names}>
          <Text numberOfLines={1}>{name}</Text>
          {times ? (
            <Text variant="caption" tone="graphite" tabular numberOfLines={1}>
              {times}
            </Text>
          ) : null}
        </View>
        {known ? (
          <View style={styles.bar}>
            <View style={styles.looking(share * looking)} />
            <View style={styles.turningRoom(share * (1 - looking))}>
              <View style={styles.turning} />
            </View>
          </View>
        ) : null}
      </View>
      <Text
        tabular
        numberOfLines={1}
        tone={statistics ? 'ink' : 'graphite'}
        style={styles.mean(mean.length > 6)}
      >
        {mean}
      </Text>
    </Pressable>
  );
}

/** Above the pairs: the four of them in one go. */
export function WholeF2lRow({ onPress }: { onPress: () => void }) {
  const { t: translate } = useTranslation();
  return (
    <LinkRow
      title={translate('training.wholeF2l')}
      detail={translate('training.wholeF2lDetail')}
      onPress={onPress}
      place="top"
    />
  );
}

/** A row that leads somewhere, with a rule on one side. */
export function LinkRow({
  title,
  detail,
  onPress,
  place,
}: {
  title: string;
  detail: string;
  onPress: () => void;
  /** At the top of a list, or at the end of a page. */
  place: 'top' | 'end';
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${detail}`}
      onPress={onPress}
      style={(state: PressState) => styles.link(place === 'top', highlighted(state))}
    >
      <View style={styles.linkText}>
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="caption" tone="graphite">
          {detail}
        </Text>
      </View>
      <Icon name="chevron" tone="graphite" size={18} />
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: (first: boolean, pressed: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.lg,
    minHeight: 76,
    borderTopWidth: first ? 0 : 1,
    borderTopColor: theme.colors.rule,
    backgroundColor: pressed ? theme.colors.wash : 'transparent',
  }),
  about: { flex: 1, minWidth: 0, gap: theme.space.sm },
  names: { flexDirection: 'row', alignItems: 'baseline', gap: theme.space.sm },
  bar: { flexDirection: 'row', alignItems: 'center', height: 8 },
  looking: (share: number) => ({
    width: `${share}%`,
    height: 2,
    borderRadius: 1,
    backgroundColor: theme.colors.graphite,
  }),
  turningRoom: (share: number) => ({ width: `${share}%`, paddingLeft: 2 }),
  turning: { height: 8, borderRadius: 2, backgroundColor: theme.colors.ink },
  mean: (long: boolean) => ({
    minWidth: 64,
    textAlign: 'right',
    fontFamily: theme.fonts.semibold,
    fontSize: long ? 17 : 22,
    lineHeight: 28,
    letterSpacing: -0.4,
  }),
  link: (top: boolean, pressed: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.md,
    minHeight: top ? 64 : 72,
    marginTop: top ? theme.space.lg : theme.space.xxl,
    borderTopWidth: top ? 0 : 1,
    borderBottomWidth: top ? 1 : 0,
    borderColor: theme.colors.rule,
    backgroundColor: pressed ? theme.colors.wash : 'transparent',
  }),
  linkText: { flex: 1 },
}));
