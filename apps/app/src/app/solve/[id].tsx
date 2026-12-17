import { and, asc, desc, eq } from 'drizzle-orm';
import { useLiveQuery } from '@/db/firstLoad';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { readMovesJson } from '@/core/cube/moves';
import { formatSolve, type Penalty } from '@/core/format/time';
import { replayOf } from '@/core/replay/timeline';
import { isPuzzleId } from '@/core/scramble';
import { placeOf } from '@/core/stats/marks';
import { measuresFor } from '@/core/stats/measures';
import { useDatabase, useRepository } from '@/db/DatabaseProvider';
import { listedSolve, sessions, solves } from '@/db/schema';
import { usePreferences } from '@/state/preferences';
import { useUndo } from '@/state/undo';
import { Button } from '@/ui/components/Button';
import { EmptyState } from '@/ui/components/EmptyState';
import { OptionList } from '@/ui/components/OptionList';
import { useOverlayLeave } from '@/ui/components/overlayLeave';
import { Screen } from '@/ui/components/Screen';
import { Segmented } from '@/ui/components/Segmented';
import { Text } from '@/ui/components/Text';
import { TextField } from '@/ui/components/TextField';
import { StickerDot } from '@/ui/components/StickerDot';
import { SolveReplay } from '@/ui/replay/SolveReplay';
import { CubePreview } from '@/ui/timer/CubePreview';
import { ScrambleTokens } from '@/ui/timer/ScrambleTokens';
import { useDocumentTitle } from '@/ui/documentTitle';
import { highlighted, type PressState } from '@/ui/press';

export default function SolveDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t: translate, i18n } = useTranslation();
  useDocumentTitle(translate('times.solve'));
  const leave = useOverlayLeave();
  const repository = useRepository();
  const precision = usePreferences((store) => store.precision);
  const showUndo = useUndo((store) => store.show);
  const database = useDatabase();
  const { data, updatedAt } = useLiveQuery(
    database.select().from(solves).where(eq(solves.id, id)).limit(1),
    [id],
  );
  const found = data[0];
  // Deleted here, the solve stays on screen while the panel leaves.
  const [leaving, setLeaving] = useState<typeof found>(undefined);
  const solve = found ?? leaving;
  const [comment, setComment] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);

  // What the time is in its session, as the list colors it.
  const sessionId = solve?.sessionId ?? '';
  const { data: sessionSolves } = useLiveQuery(
    database
      .select(listedSolve)
      .from(solves)
      .where(eq(solves.sessionId, sessionId))
      .orderBy(asc(solves.createdAt)),
    [sessionId],
  );
  const solvePuzzle = solve?.puzzle ?? '';
  const place = useMemo(
    () =>
      solve && sessionSolves.some((listed) => listed.id === solve.id)
        ? placeOf(sessionSolves, solve.id, measuresFor(solvePuzzle, false)[0]!)
        : null,
    [solve, sessionSolves, solvePuzzle],
  );
  // It moves only to a session of its puzzle, as from the list.
  const { data: targets } = useLiveQuery(
    database
      .select()
      .from(sessions)
      .where(and(eq(sessions.archived, false), eq(sessions.puzzle, solvePuzzle)))
      .orderBy(desc(sessions.pinned), asc(sessions.sort), asc(sessions.createdAt)),
    [solvePuzzle],
  );
  const otherSessions = targets.filter((other) => other.id !== sessionId);

  // Only a solve made with a smart cube has its turns; the others are as ever.
  const movesJson = solve?.movesJson ?? null;
  const scramble = solve?.scramble ?? '';
  const replay = useMemo(() => {
    const moves = readMovesJson(movesJson, scramble);
    return moves && replayOf(moves, scramble);
  }, [movesJson, scramble]);

  const close = () =>
    leave(() => (router.canGoBack() ? router.back() : router.replace('/history')));

  if (!solve) {
    // Read and not found: deleted (here or by sync), or a link to another device's.
    const missing = updatedAt !== undefined;
    return (
      <Screen action={<Button label={translate('common.done')} onPress={close} />} sheet>
        {missing ? (
          <EmptyState
            title={translate('times.missingTitle')}
            body={translate('times.missingBody')}
          />
        ) : null}
      </Screen>
    );
  }

  const puzzle = isPuzzleId(solve.puzzle) ? solve.puzzle : '333';
  const puzzleLabel = translate(`puzzles.${puzzle}`);
  const timeText = formatSolve(solve.timeMs, solve.penalty, precision);
  const date = new Date(solve.createdAt).toLocaleString(i18n.language, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const remove = async () => {
    setLeaving(solve);
    const deleted = await repository.deleteSolve(solve.id);
    close();
    if (deleted) showUndo(translate('times.deleted'), () => void repository.restoreSolve(deleted));
  };

  const move = async (targetId: string) => {
    const target = otherSessions.find((other) => other.id === targetId);
    if (!target) return;
    const places = await repository.moveSolves([solve.id], target.id);
    // It leaves this session: the sheet closes, and the bar under it can undo.
    close();
    if (Object.keys(places).length > 0) {
      showUndo(
        translate('times.moved', { count: 1, session: target.name }),
        () => void repository.returnSolves(places),
      );
    }
  };

  const context = [
    place?.mark === 'best' ? translate('times.bestSingle') : null,
    place?.mark === 'worst' ? translate('times.worstSingle') : null,
    place?.inBest ? translate('times.inBest', { measure: place.inBest }) : null,
  ].filter((line) => line !== null);

  return (
    <Screen sheet>
      <View style={styles.header}>
        <Text variant="body" tone="graphite" style={styles.date}>
          {`${date}   ${puzzleLabel}`}
        </Text>
        <Button label={translate('common.done')} onPress={close} />
      </View>
      <View style={styles.headline}>
        <Text
          variant="timer"
          tabular
          tone={place?.mark === 'best' ? 'good' : place?.mark === 'worst' ? 'bad' : 'ink'}
          accessibilityRole="header"
          numberOfLines={1}
          adjustsFontSizeToFit
          style={styles.time(timeText.length)}
        >
          {timeText}
        </Text>
        {context.length > 0 ? (
          <Text variant="body" tone="graphite">
            {context.join(' · ')}
          </Text>
        ) : null}
      </View>

      <Segmented<Penalty>
        title={translate('times.penalty')}
        hideTitle
        segments={[
          { value: 'none', label: translate('times.noPenalty') },
          { value: 'plus2', label: '+2' },
          { value: 'dnf', label: 'DNF' },
        ]}
        value={solve.penalty}
        onChange={(penalty) => void repository.setPenalty(solve.id, penalty)}
      />

      {replay ? (
        <SolveReplay
          key={`${solve.id} ${movesJson}`}
          solve={solve}
          replay={replay}
          title={`${timeText} (${puzzleLabel})`}
          precision={precision}
        />
      ) : null}

      <View style={styles.scramble}>
        <CubePreview scramble={solve.scramble} puzzle={puzzle} width={240} />
        <ScrambleTokens scramble={solve.scramble} puzzle={puzzle} placeholder="" />
      </View>

      <TextField
        label={translate('times.comment')}
        value={comment ?? solve.comment ?? ''}
        onChangeText={setComment}
        onBlur={() => comment !== null && void repository.setComment(solve.id, comment)}
        placeholder={translate('times.commentPlaceholder')}
        multiline
      />

      <View style={styles.actions}>
        <Button
          label={translate('times.share')}
          kind="primary"
          onPress={() => router.push({ pathname: '/share', params: { solve: solve.id } })}
        />
        <View style={styles.quiet}>
          {otherSessions.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: moving }}
              onPress={() => setMoving((open) => !open)}
              hitSlop={6}
              style={(state: PressState) => styles.delete(highlighted(state) || moving)}
            >
              <Text variant="bodyStrong">{translate('times.move')}</Text>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            onPress={() => void remove()}
            hitSlop={6}
            style={(state: PressState) => styles.delete(highlighted(state))}
          >
            <Text variant="bodyStrong" tone="danger">
              {translate('times.delete')}
            </Text>
          </Pressable>
        </View>
      </View>

      {moving && otherSessions.length > 0 ? (
        <View style={styles.moving}>
          <Text variant="caption" tone="graphite">
            {translate('times.moveTo')}
          </Text>
          <OptionList
            role="button"
            options={otherSessions.map((other) => ({
              key: other.id,
              label: other.name,
              leading: <StickerDot color={other.color} size={12} />,
              onPress: () => void move(other.id),
            }))}
          />
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create((theme) => ({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.space.md,
  },
  date: { flexShrink: 1 },
  // Web can't shrink text to fit: longer times step down.
  headline: { marginTop: theme.space.lg, marginBottom: theme.space.xl, gap: theme.space.xs },
  time: (length: number) => ({ fontSize: length > 7 ? 64 : length > 5 ? 80 : 96 }),
  delete: (pressed: boolean) => ({
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: theme.space.sm,
    borderRadius: theme.radius.pill,
    backgroundColor: pressed ? theme.colors.wash : 'transparent',
  }),
  scramble: { alignItems: 'center', gap: theme.space.lg, marginBottom: theme.space.xxl },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.space.md,
  },
  quiet: { flexDirection: 'row', alignItems: 'center', gap: theme.space.xs },
  moving: { marginTop: theme.space.lg, gap: theme.space.sm },
}));
