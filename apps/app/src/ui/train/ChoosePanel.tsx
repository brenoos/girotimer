import { router } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import type { Case, CaseKind } from '@/core/cube/cases';
import { entriesOf } from '@/core/drills/records';
import { useTrainingChoices } from '@/state/training';

import { Button } from '../components/Button';
import { Text } from '../components/Text';
import { caseLists, Choose, Pick, Start, type Choice } from './Choose';
import { CrossChoice } from './CrossPanel';
import { useTries } from './useTries';

/**
 * The desk's column on the right in the Training tab: what to train of the stage open
 * in the middle, and the way to begin. The training itself is a page of its own.
 */
export function ChoosePanel({ item = null }: { item?: Case | null }) {
  const tab = useTrainingChoices((store) => store.tab);
  if (item) return <CaseChoosing key={item.name} item={item} />;
  return tab === 'cross' ? <CrossChoosing /> : <CasesChoosing key={tab} kind={tab} />;
}

/** A case open in the middle: that one, as many times as the person wants. */
function CaseChoosing({ item }: { item: Case }) {
  const { t: translate } = useTranslation();
  return (
    <Panel title={translate('training.trainCase', { name: item.name })}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text tone="graphite">{translate('training.caseEndless')}</Text>
        <Start
          onStart={() =>
            router.push({ pathname: '/drill', params: { kind: item.kind, case: item.name } })
          }
        />
      </ScrollView>
    </Panel>
  );
}

function Panel({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={styles.panel}>
      <View style={styles.header}>
        <Text variant="title" accessibilityRole="header" numberOfLines={1} style={styles.title}>
          {title}
        </Text>
        {action}
      </View>
      {children}
    </View>
  );
}

function CrossChoosing() {
  const { t: translate } = useTranslation();
  return (
    <Panel title={translate('training.trainKind.cross')}>
      <ScrollView contentContainerStyle={styles.content}>
        <CrossChoice />
        <Start onStart={() => router.push({ pathname: '/drill', params: { kind: 'cross' } })} />
      </ScrollView>
    </Panel>
  );
}

function CasesChoosing({ kind }: { kind: CaseKind }) {
  const { t: translate } = useTranslation();
  const { tries, complete } = useTries([kind]);
  const lists = useMemo(() => caseLists(entriesOf(kind, tries)), [kind, tries]);
  const [chosen, setChosen] = useState<Choice | null>(null);
  const [picking, setPicking] = useState(false);
  const choice = chosen ?? (lists.slowest.length > 0 ? 'slowest' : 'all');
  const start = (next: Choice) =>
    router.push({ pathname: '/drill', params: { kind, choice: next } });

  if (picking) {
    const done = () => {
      const picked = useTrainingChoices.getState().picked[kind];
      if (picked.length > 0) setChosen('picked');
      else if (choice === 'picked') setChosen('all');
      setPicking(false);
    };
    return (
      <Panel
        title={translate('training.pick')}
        action={<Button label={translate('common.done')} onPress={done} />}
      >
        <Pick kind={kind} onStart={() => start('picked')} />
      </Panel>
    );
  }
  return (
    <Panel title={translate(`training.trainKind.${kind}`)}>
      {/* Until the tries are read, "the slowest" isn't known yet. */}
      {complete ? (
        <Choose
          kind={kind}
          lists={lists}
          choice={choice}
          onChoose={setChosen}
          onPick={() => setPicking(true)}
          onStart={() => start(choice)}
        />
      ) : null}
    </Panel>
  );
}

const styles = StyleSheet.create((theme) => ({
  panel: { flex: 1, paddingTop: theme.space.xl },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.space.md,
    minHeight: 44,
    paddingLeft: theme.space.xl,
    paddingRight: theme.space.lg,
  },
  title: { flexShrink: 1 },
  content: {
    paddingTop: theme.space.xl,
    paddingHorizontal: theme.space.xl,
    paddingBottom: theme.space.xxl,
  },
}));
