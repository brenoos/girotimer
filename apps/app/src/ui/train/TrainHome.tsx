import { router } from 'expo-router';
import { useEffect, useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { CASE_ORDERS, entriesOf, listedCases } from '@/core/drills/records';
import { useDevice } from '@/state/device';
import { usePreferences } from '@/state/preferences';
import { useTrainingChoices, type CasesTab } from '@/state/training';
import { highlighted, type PressState } from '@/ui/press';

import { DeviceIcon } from '../components/DeviceIcon';
import { Icon } from '../components/Icon';
import { MenuHost } from '../components/MenuHost';
import { Screen } from '../components/Screen';
import { Segmented } from '../components/Segmented';
import { Select } from '../components/Select';
import { Text } from '../components/Text';
import { useDocumentTitle } from '../documentTitle';
import { CaseRow, WholeF2lRow } from './CaseRow';
import { CrossPanel } from './CrossPanel';
import { Pill } from './Pill';
import { scrambler } from './scrambler';
import { useGradually } from './useGradually';
import { useTries } from './useTries';

const TABS: readonly CasesTab[] = ['cross', 'f2l', 'oll', 'pll'];

/**
 * The Training tab: the cases of each stage, with what is known of them, and the way
 * into training. `page` is the phone's tab, with the way to start in the list; `stage`
 * is the middle of the desk, whose column on the right says what to train
 * (`ChoosePanel`). Without the shelf, the stage has its own way back to the timer.
 */
export function TrainHome({ layout, back = false }: { layout: 'page' | 'stage'; back?: boolean }) {
  const { t: translate } = useTranslation();
  useDocumentTitle(layout === 'page' ? translate('tabs.train') : null);
  const page = layout === 'page';

  // So the first scramble of a training is soon there.
  useEffect(() => scrambler().prepare(), []);

  if (page) {
    return (
      <Screen title={translate('tabs.train')}>
        <Cases start />
      </Screen>
    );
  }
  return (
    <TrainStage
      title={translate('tabs.train')}
      back={
        back ? (
          <BackLink
            label={translate('training.backToTimer')}
            spoken={translate('training.backToTimerLabel')}
            onPress={() => router.navigate('/')}
          />
        ) : null
      }
    >
      <Cases start={false} />
    </TrainStage>
  );
}

/** The middle of the desk in the Training tab: a column with its title, and a way back. */
export function TrainStage({
  title,
  back = null,
  children,
}: {
  title: string;
  back?: ReactNode;
  children: ReactNode;
}) {
  // Its own room for menus: the desk's middle isn't a Screen.
  return (
    <MenuHost style={styles.stage}>
      <ScrollView style={styles.stage} contentContainerStyle={styles.stageContent}>
        {back}
        <Text variant="display" accessibilityRole="header" style={styles.stageTitle(back !== null)}>
          {title}
        </Text>
        {children}
      </ScrollView>
    </MenuHost>
  );
}

function Cases({ start }: { start: boolean }) {
  const { t: translate } = useTranslation();
  const tab = useTrainingChoices((store) => store.tab);
  const setTab = useTrainingChoices((store) => store.setTab);
  return (
    <>
      <SmartCubeHint />
      <View style={styles.tabs}>
        <Segmented<CasesTab>
          title={translate('training.stage')}
          hideTitle
          segments={TABS.map((value) => ({ value, label: translate(`cube.stages.${value}`) }))}
          value={tab}
          onChange={setTab}
        />
      </View>
      {tab === 'cross' ? (
        <CrossPanel start={start} />
      ) : (
        <CaseList key={tab} kind={tab} start={start} />
      )}
    </>
  );
}

/**
 * What a smart cube would add, and the way to connect it, until one has been
 * connected or the person said "Not now". Any cube trains; one connected
 * splits each case into recognizing and executing.
 */
function SmartCubeHint() {
  const { t: translate } = useTranslation();
  const cube = useDevice((store) => store.status === 'connected' && store.kind === 'cube');
  const hasCube = usePreferences((store) => store.smartCube !== null);
  const dismissed = usePreferences((store) => store.smartCubeHintDismissed);
  const dismiss = usePreferences((store) => store.setSmartCubeHintDismissed);
  if (cube || hasCube || dismissed) return null;
  const title = translate('training.smartCube');
  const detail = translate('training.smartCubeDetail');
  return (
    <View style={styles.hint}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${detail}`}
        onPress={() => router.push('/bluetooth')}
        style={(state: PressState) => styles.hintLink(highlighted(state))}
      >
        <DeviceIcon device="cube" connected={false} size={22} />
        <View style={styles.hintText}>
          <Text variant="bodyStrong">{title}</Text>
          <Text variant="caption" tone="graphite">
            {detail}
          </Text>
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={translate('common.notNow')}
        onPress={() => dismiss(true)}
        style={(state: PressState) => styles.hintDismiss(highlighted(state))}
      >
        <Text variant="caption" tone="graphite">
          {translate('common.notNow')}
        </Text>
      </Pressable>
    </View>
  );
}

/**
 * Back to where this came from, as Escape does: the timer, where the desk has no shelf,
 * or the list from a case.
 */
export function BackLink({
  label,
  spoken,
  onPress,
}: {
  label: string;
  spoken: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={spoken}
      onPress={onPress}
      style={(state: PressState) => styles.back(highlighted(state))}
    >
      <Icon name="back" size={20} active />
      <Text variant="bodyStrong">{label}</Text>
    </Pressable>
  );
}

function CaseList({ kind, start }: { kind: Exclude<CasesTab, 'cross'>; start: boolean }) {
  const { t: translate } = useTranslation();
  // In its final order from the start: rows don't change places under the finger.
  const { tries, complete: known } = useTries([kind]);
  const chosen = useTrainingChoices((store) => store.order[kind] ?? null);
  const setOrder = useTrainingChoices((store) => store.setOrder);
  const { withSplit, order, entries } = useMemo(
    () => listedCases(entriesOf(kind, tries), chosen),
    [kind, tries, chosen],
  );
  // An order only means something once some case has times.
  const ordered = entries.some(({ statistics }) => statistics !== null);
  const longest = Math.max(...entries.map(({ statistics }) => statistics?.mean ?? 0));
  const shown = useGradually(known ? entries.length : 0);

  return (
    <View>
      {kind === 'f2l' ? (
        <WholeF2lRow
          onPress={() => router.push({ pathname: '/drill', params: { kind: 'f2lFull' } })}
        />
      ) : null}
      <View style={styles.head(start)}>
        {known && ordered ? (
          <Select
            title={translate('training.order')}
            hideTitle
            choices={CASE_ORDERS.map((value) => ({
              value,
              label: translate(`training.orders.${value}`),
            }))}
            value={order}
            onChange={(next) => setOrder(kind, next)}
          />
        ) : (
          <Text tone="graphite" style={styles.order}>
            {known ? translate('training.times') : ''}
          </Text>
        )}
        {start ? (
          <Pill
            label={translate('training.train')}
            kind="primary"
            onPress={() => router.push({ pathname: '/drill', params: { kind } })}
          />
        ) : null}
      </View>
      {entries.slice(0, shown).map(({ name, statistics }, index) => (
        <CaseRow
          key={name}
          name={name}
          statistics={statistics}
          withSplit={withSplit}
          longest={longest}
          first={index === 0}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  stage: { flex: 1 },
  // In the middle of the stage, as the timer is: on a wide window it doesn't leave
  // the space beside it empty.
  stageContent: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    paddingTop: theme.space.xl,
    paddingHorizontal: theme.space.xxl,
    paddingBottom: theme.space.xxxl,
  },
  stageTitle: (back: boolean) => ({
    marginTop: back ? theme.space.sm : 0,
    marginBottom: theme.space.xl,
  }),
  back: (pressed: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: theme.space.xs,
    minHeight: 44,
    marginLeft: -theme.space.sm,
    paddingLeft: theme.space.xs,
    paddingRight: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: pressed ? theme.colors.wash : 'transparent',
  }),
  hint: {
    flexDirection: 'row',
    alignItems: 'stretch',
    minHeight: 64,
    marginBottom: theme.space.lg,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.rule,
    overflow: 'hidden',
  },
  hintLink: (pressed: boolean) => ({
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.md,
    paddingVertical: theme.space.md,
    paddingLeft: theme.space.lg,
    paddingRight: theme.space.sm,
    backgroundColor: pressed ? theme.colors.wash : 'transparent',
  }),
  hintDismiss: (pressed: boolean) => ({
    justifyContent: 'center',
    paddingHorizontal: theme.space.lg,
    backgroundColor: pressed ? theme.colors.wash : 'transparent',
  }),
  hintText: { flex: 1 },
  // Segmented carries its own bottom margin.
  tabs: { marginBottom: -theme.space.xl },
  head: (start: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.space.md,
    minHeight: start ? undefined : 44,
    marginTop: theme.space.lg,
    marginBottom: theme.space.sm,
  }),
  order: { flexShrink: 1 },
}));
