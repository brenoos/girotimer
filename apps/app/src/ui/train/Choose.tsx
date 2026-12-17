import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { casesOf, type CaseKind } from '@/core/cube/cases';
import { groupsOf } from '@/core/cube/groups';
import { slowestNames, untrainedNames, type CaseEntry } from '@/core/drills/records';
import { useDevice } from '@/state/device';
import { useTrainingChoices, type DrillTiming } from '@/state/training';
import { highlighted, type PressState } from '@/ui/press';

import { Icon } from '../components/Icon';
import { Segmented } from '../components/Segmented';
import { Text } from '../components/Text';
import { CasePicture } from './CasePicture';
import { Pill } from './Pill';
import { useGradually } from './useGradually';

export type Choice = 'slowest' | 'untrained' | 'all' | 'picked';
export const CHOICES: readonly Choice[] = ['slowest', 'untrained', 'all', 'picked'];
/** How many of the slowest cases are trained. */
export const SLOWEST = 8;

/** The cases that what is known picks: the slowest, and those never met. */
export type CaseLists = { slowest: readonly string[]; untrained: readonly string[] };

export function caseLists(entries: readonly CaseEntry[]): CaseLists {
  return { slowest: slowestNames(entries, SLOWEST), untrained: untrainedNames(entries) };
}

/** The cases a choice trains. */
export function namesOf(kind: CaseKind, choice: Choice, lists: CaseLists): string[] {
  if (choice === 'slowest') return [...lists.slowest];
  if (choice === 'untrained') return [...lists.untrained];
  if (choice === 'picked') return [...useTrainingChoices.getState().picked[kind]];
  return casesOf(kind).map(({ name }) => name);
}

/**
 * What to train: the slowest cases, those never trained (once some were), all of
 * them or the ones chosen one by one.
 */
export function Choose({
  kind,
  lists,
  choice,
  onChoose,
  onPick,
  onStart,
}: {
  kind: CaseKind;
  lists: CaseLists;
  choice: Choice;
  onChoose: (choice: Choice) => void;
  onPick: () => void;
  onStart: (names: readonly string[]) => void;
}) {
  const { t: translate } = useTranslation();
  const picked = useTrainingChoices((store) => store.picked[kind]);
  const all = casesOf(kind);
  const { slowest, untrained } = lists;
  const names =
    choice === 'slowest'
      ? slowest
      : choice === 'untrained'
        ? untrained
        : choice === 'all'
          ? all.map(({ name }) => name)
          : picked;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View accessibilityRole="radiogroup">
        {slowest.length > 0 ? (
          <ChoiceRow
            title={translate('training.slowest')}
            detail={translate('training.slowestDetail', { count: slowest.length })}
            selected={choice === 'slowest'}
            first
            onPress={() => onChoose('slowest')}
          />
        ) : null}
        {slowest.length > 0 && untrained.length > 0 ? (
          <ChoiceRow
            title={translate('training.untrained')}
            detail={translate('training.untrainedDetail', { count: untrained.length })}
            selected={choice === 'untrained'}
            onPress={() => onChoose('untrained')}
          />
        ) : null}
        <ChoiceRow
          title={translate('training.all')}
          detail={translate('training.allDetail', { count: all.length })}
          selected={choice === 'all'}
          first={slowest.length === 0}
          onPress={() => onChoose('all')}
        />
        {picked.length > 0 ? (
          <ChoiceRow
            title={translate('training.chosen')}
            detail={translate('training.chosenDetail', { count: picked.length })}
            selected={choice === 'picked'}
            onPress={() => onChoose('picked')}
          />
        ) : null}
      </View>
      <ChoiceRow
        title={translate('training.pick')}
        detail={translate('training.pickDetail')}
        onPress={onPick}
      />
      <Start disabled={names.length === 0} onStart={() => onStart(names)} />
    </ScrollView>
  );
}

/**
 * How it's timed, with a smart cube connected, and the way to begin: under the choice
 * of what to train.
 */
export function Start({ disabled = false, onStart }: { disabled?: boolean; onStart: () => void }) {
  const { t: translate } = useTranslation();
  const connected = useDevice((store) => store.status === 'connected' && store.kind === 'cube');
  const timing = useTrainingChoices((store) => store.timing);
  const setTiming = useTrainingChoices((store) => store.setTiming);
  return (
    <>
      {connected ? (
        <View style={styles.timing}>
          <Segmented<DrillTiming>
            title={translate('training.timing')}
            segments={[
              { value: 'cube', label: translate('training.timingCube') },
              { value: 'hand', label: translate('training.timingHand') },
            ]}
            value={timing}
            onChange={setTiming}
          />
        </View>
      ) : null}
      <View style={styles.start(connected)}>
        <Pill
          label={translate('training.start')}
          kind="wide"
          disabled={disabled}
          onPress={onStart}
        />
      </View>
      <Text variant="caption" tone="graphite">
        {translate('training.notInSession')}
      </Text>
    </>
  );
}

/** Something to choose, or (without `selected`) to open. */
function ChoiceRow({
  title,
  detail,
  selected,
  first = false,
  onPress,
}: {
  title: string;
  detail: string;
  selected?: boolean;
  first?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole={selected === undefined ? 'button' : 'radio'}
      aria-checked={selected}
      accessibilityLabel={`${title}, ${detail}`}
      onPress={onPress}
      style={(state: PressState) => styles.row(first, highlighted(state))}
    >
      <View style={styles.rowText}>
        <Text>{title}</Text>
        <Text variant="caption" tone="graphite">
          {detail}
        </Text>
      </View>
      {selected === undefined ? (
        <Icon name="chevron" tone="graphite" size={18} />
      ) : selected ? (
        <Icon name="check" size={20} active />
      ) : null}
    </Pressable>
  );
}

type Line =
  | { type: 'group'; id: string; names: readonly string[] }
  | { type: 'case'; name: string; first: boolean };

/** The cases, to choose one by one, or a whole family at once. */
export function Pick({
  kind,
  onStart,
}: {
  kind: CaseKind;
  onStart: (names: readonly string[]) => void;
}) {
  const { t: translate } = useTranslation();
  const { picked: allPicked, setPicked } = useTrainingChoices();
  const picked = allPicked[kind];
  const all = casesOf(kind);
  // In the order of the tables, however they were chosen.
  const choose = (wanted: (name: string) => boolean) =>
    setPicked(kind, all.map((item) => item.name).filter(wanted));
  const toggle = (name: string) =>
    choose((each) => (each === name ? !picked.includes(each) : picked.includes(each)));
  const toggleGroup = (names: readonly string[], on: boolean) =>
    choose((each) => (names.includes(each) ? on : picked.includes(each)));

  // OLLs and PLLs come by their families, each a step to choose whole; the pairs in a list.
  const groups = groupsOf(kind);
  const lines: Line[] =
    groups.length > 0
      ? groups.flatMap(({ id, names }): Line[] => [
          { type: 'group', id, names },
          ...names.map((name, index): Line => ({ type: 'case', name, first: index === 0 })),
        ])
      : all.map(({ name }, index) => ({ type: 'case', name, first: index === 0 }));
  const shown = useGradually(lines.length);

  return (
    <View style={styles.pick}>
      <ScrollView style={styles.pickList} contentContainerStyle={styles.pickContent}>
        {lines.slice(0, shown).map((line, index) => {
          if (line.type === 'group') {
            const name = translate(`training.groups.${line.id}`);
            const whole = line.names.every((each) => picked.includes(each));
            return (
              <View key={line.id} style={styles.groupHead(index === 0)}>
                <Text variant="bodyStrong" accessibilityRole="header" style={styles.rowText}>
                  {name}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={translate(
                    whole ? 'training.groupNoneLabel' : 'training.groupAllLabel',
                    { group: name, count: line.names.length },
                  )}
                  onPress={() => toggleGroup(line.names, !whole)}
                  hitSlop={6}
                  style={(state: PressState) => styles.groupAction(highlighted(state))}
                >
                  <Text variant="caption" tone="graphite">
                    {translate(whole ? 'training.groupNone' : 'training.groupAll', {
                      count: line.names.length,
                    })}
                  </Text>
                </Pressable>
              </View>
            );
          }
          const { name, first } = line;
          const selected = picked.includes(name);
          return (
            <Pressable
              key={name}
              accessibilityRole="checkbox"
              aria-checked={selected}
              accessibilityLabel={name}
              onPress={() => toggle(name)}
              style={(state: PressState) => styles.pickRow(first, highlighted(state))}
            >
              <CasePicture name={name} size={44} pairSize={48} />
              <Text variant={selected ? 'bodyStrong' : 'body'} style={styles.rowText}>
                {name}
              </Text>
              {selected ? <Icon name="check" size={20} active /> : null}
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={styles.pickStart}>
        <Pill
          label={
            picked.length > 0
              ? translate('training.startWith', { count: picked.length })
              : translate('training.start')
          }
          kind="wide"
          disabled={picked.length === 0}
          onPress={() => onStart(picked)}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  content: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    paddingTop: theme.space.xl,
    paddingHorizontal: theme.space.xl,
    paddingBottom: theme.space.xxl,
  },
  row: (first: boolean, pressed: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.md,
    minHeight: 64,
    borderTopWidth: first ? 0 : 1,
    borderTopColor: theme.colors.rule,
    backgroundColor: pressed ? theme.colors.wash : 'transparent',
  }),
  rowText: { flex: 1 },
  timing: { marginTop: theme.space.xl },
  // Segmented carries its own bottom margin.
  start: (after: boolean) => ({
    marginTop: after ? theme.space.sm : theme.space.xxl,
    marginBottom: theme.space.lg,
  }),
  pick: { flex: 1 },
  pickList: { flex: 1 },
  pickContent: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    paddingTop: theme.space.lg,
    paddingHorizontal: theme.space.xl,
  },
  groupHead: (first: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.md,
    minHeight: 44,
    marginTop: first ? 0 : theme.space.xl,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.rule,
  }),
  // Pulled out by its own padding, so the words end where the checks do.
  groupAction: (pressed: boolean) => ({
    minHeight: 36,
    justifyContent: 'center',
    marginRight: -theme.space.sm,
    paddingHorizontal: theme.space.sm,
    borderRadius: theme.radius.pill,
    backgroundColor: pressed ? theme.colors.wash : 'transparent',
  }),
  pickRow: (first: boolean, pressed: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.lg,
    minHeight: 64,
    borderTopWidth: first ? 0 : 1,
    borderTopColor: theme.colors.rule,
    backgroundColor: pressed ? theme.colors.wash : 'transparent',
  }),
  pickStart: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    paddingHorizontal: theme.space.xl,
    paddingVertical: theme.space.lg,
  },
}));
