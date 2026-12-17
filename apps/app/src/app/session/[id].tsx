import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, View, type TextInput } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { suggestedColor } from '@/core/sessions/color';
import { isPuzzleId, PUZZLE_IDS, type PuzzleId } from '@/core/scramble';
import { suggestedName } from '@/core/sessions/name';
import { useRepository } from '@/db/DatabaseProvider';
import type { Session } from '@/db/schema';
import { useNotice } from '@/state/notice';
import { usePreferences } from '@/state/preferences';
import { Button } from '@/ui/components/Button';
import { ChoiceGrid } from '@/ui/components/ChoiceGrid';
import { ColorPicker } from '@/ui/components/ColorPicker';
import { EmptyState } from '@/ui/components/EmptyState';
import { useOverlayEntered, useOverlayLeave } from '@/ui/components/overlayLeave';
import { Screen } from '@/ui/components/Screen';
import { TextField } from '@/ui/components/TextField';
import { confirm } from '@/ui/confirm';
import { stickerColors, type StickerColor } from '@/ui/tokens';
import { useDocumentTitle } from '@/ui/documentTitle';

/** Create (`/session/new`) or edit (`/session/<id>`) a session. */
export default function SessionEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const { t: translate } = useTranslation();
  useDocumentTitle(isNew ? translate('sessions.new') : translate('sessions.edit'));
  const leave = useOverlayLeave();
  const repository = useRepository();
  const setActiveSessionId = usePreferences((store) => store.setActiveSessionId);
  const showNotice = useNotice((store) => store.show);
  /** The other sessions' names: one left without a name takes its puzzle's. */
  const [taken, setTaken] = useState<readonly string[]>([]);
  useEffect(() => {
    let cancelled = false;
    void repository.listSessions().then((all) => {
      if (!cancelled) setTaken(all.filter((other) => other.id !== id).map((other) => other.name));
    });
    return () => {
      cancelled = true;
    };
  }, [id, repository]);

  const [session, setSession] = useState<Session | null>(null);
  const [name, setName] = useState('');
  const [puzzle, setPuzzle] = useState<PuzzleId>('333');
  const [color, setColor] = useState<StickerColor>('blue');
  /** A session with solves keeps its puzzle: they were scrambled for it. */
  const [hasSolves, setHasSolves] = useState(false);
  /** Edited by a link to a session that isn't (or no longer is) on this device. */
  const [missing, setMissing] = useState(false);

  // A new session starts in its name field. Native focuses on mount; the web
  // waits until the panel has slid in, or the browser scrolls the page to
  // reach the field and the slide is lost.
  const nameField = useRef<ComponentRef<typeof TextInput>>(null);
  const entered = useOverlayEntered();
  useEffect(() => {
    if (isNew && entered && Platform.OS === 'web') nameField.current?.focus();
  }, [isNew, entered]);

  // A new session takes a color no other has: the color is how it's told apart.
  const colorChosen = useRef(false);
  useEffect(() => {
    if (!isNew) return;
    let cancelled = false;
    void repository.listSessions().then((active) => {
      if (cancelled || colorChosen.current) return;
      setColor(
        suggestedColor(
          stickerColors,
          active.map((each) => each.color),
        ),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [isNew, repository]);
  const chooseColor = (chosen: StickerColor) => {
    colorChosen.current = true;
    setColor(chosen);
  };

  useEffect(() => {
    if (isNew) return;
    let cancelled = false;
    void Promise.all([repository.getSession(id), repository.countSolves(id)]).then(
      ([found, solveCount]) => {
        if (cancelled) return;
        if (!found) {
          setMissing(true);
          return;
        }
        setSession(found);
        setName(found.name);
        setPuzzle(isPuzzleId(found.puzzle) ? found.puzzle : '333');
        setColor(found.color);
        setHasSolves(solveCount > 0);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [id, isNew, repository]);

  const close = () => leave(() => (router.canGoBack() ? router.back() : router.replace('/')));
  const suggestion = suggestedName(translate(`puzzles.${puzzle}`), taken);
  const trimmed = name.trim() || suggestion;

  const save = async () => {
    if (isNew) {
      const created = await repository.createSession({ name: trimmed, puzzle, color });
      setActiveSessionId(created.id);
      // The timer is now of the new session: said once it shows, over the page.
      showNotice('done', translate('sessions.created', { name: created.name }));
    } else {
      await repository.updateSession(id, {
        name: trimmed,
        color,
        ...(hasSolves ? {} : { puzzle }),
      });
    }
    close();
  };

  const togglePin = async () => {
    if (!session) return;
    await repository.updateSession(session.id, { pinned: !session.pinned });
    close();
  };

  const archive = async () => {
    if (!session) return;
    await repository.archiveSession(session.id);
    close();
  };

  const remove = async () => {
    if (!session) return;
    const ok = await confirm({
      title: translate('sessions.deleteTitle', { name: session.name }),
      message: translate('sessions.deleteMessage'),
      confirmLabel: translate('common.delete'),
      cancelLabel: translate('common.cancel'),
      destructive: true,
    });
    if (!ok) return;
    await repository.deleteSession(session.id);
    close();
  };

  const colorLabels = Object.fromEntries(
    stickerColors.map((color) => [color, translate(`colors.${color}`)]),
  ) as Record<StickerColor, string>;

  if (missing) {
    return (
      <Screen action={<Button label={translate('common.done')} onPress={close} />} sheet>
        <EmptyState
          title={translate('sessions.missingTitle')}
          body={translate('sessions.missingBody')}
        />
      </Screen>
    );
  }

  return (
    <Screen
      title={isNew ? translate('sessions.new') : translate('sessions.edit')}
      action={
        <View style={styles.headerActions}>
          <Button label={translate('common.cancel')} onPress={close} />
          <Button label={translate('common.save')} kind="primary" onPress={save} />
        </View>
      }
      sheet
    >
      <TextField
        label={translate('sessions.name')}
        value={name}
        onChangeText={setName}
        placeholder={isNew ? suggestion : translate('sessions.namePlaceholder')}
        ref={nameField}
        autoFocus={isNew && Platform.OS !== 'web'}
        returnKeyType="done"
        onSubmitEditing={save}
        maxLength={40}
      />
      <ColorPicker
        title={translate('sessions.color')}
        value={color}
        labels={colorLabels}
        onChange={chooseColor}
      />
      <ChoiceGrid
        title={translate('sessions.puzzle')}
        choices={PUZZLE_IDS.map((puzzleId) => ({
          value: puzzleId,
          label: translate(`puzzles.${puzzleId}`),
        }))}
        value={puzzle}
        onChange={setPuzzle}
        disabled={hasSolves}
        note={hasSolves ? translate('sessions.puzzleLocked') : undefined}
      />

      {session ? (
        <View style={styles.actions}>
          <Button
            label={session.pinned ? translate('sessions.unpin') : translate('sessions.pin')}
            onPress={togglePin}
          />
          <Button label={translate('sessions.archive')} onPress={archive} />
          <Button label={translate('sessions.delete')} onPress={remove} />
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create((theme) => ({
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
  actions: {
    alignItems: 'flex-start',
    gap: theme.space.xs,
    borderTopWidth: 1,
    borderTopColor: theme.colors.rule,
    paddingTop: theme.space.lg,
  },
}));
