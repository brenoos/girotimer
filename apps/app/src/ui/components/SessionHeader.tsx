import * as Haptics from 'expo-haptics';
import { router, type Href } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { useActiveSession } from '@/db/DatabaseProvider';
import { usePreferences } from '@/state/preferences';
import { highlighted, type PressState } from '@/ui/press';
import { Archived, SessionRows, useSessionList } from '@/ui/sessions/SessionList';

import { space } from '../tokens';
import { Icon } from './Icon';
import { Sheet } from './Sheet';
import { StickerDot } from './StickerDot';
import { Text } from './Text';

/**
 * Active session name with its sticker mark. Tapping it opens the sessions in
 * a sheet: switch to another one, change them or start a new one, without
 * leaving the screen.
 */
export function SessionHeader() {
  const session = useActiveSession();
  const { t: translate } = useTranslation();
  // The header is on several tabs at once: the list is read only while its sheet is up.
  const [sheet, setSheet] = useState<'closed' | 'open' | 'closing'>('closed');
  /** The screen to open once the sheet is gone: iOS opens none while it leaves. */
  const next = useRef<Href | null>(null);

  const open = () => {
    next.current = null;
    setSheet('open');
  };
  const closed = () => {
    setSheet((previous) => (previous === 'closing' ? 'closed' : previous));
    if (next.current === null) return;
    router.push(next.current);
    next.current = null;
  };

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityHint={translate('sessions.switch')}
        onPress={open}
        style={(state: PressState) => styles.header(highlighted(state))}
        hitSlop={space.md}
      >
        <StickerDot />
        <Text variant="bodyStrong" numberOfLines={1} style={styles.name}>
          {session.name}
        </Text>
        <Text variant="body" tone="graphite">
          {translate(`puzzles.${session.puzzle}`, { defaultValue: session.puzzle })}
        </Text>
      </Pressable>
      {sheet === 'closed' ? null : (
        <SessionSwitcher
          open={sheet === 'open'}
          onClose={() => setSheet('closing')}
          onClosed={closed}
          onLeave={(href) => {
            next.current = href;
            setSheet('closing');
          }}
        />
      )}
    </>
  );
}

function SessionSwitcher({
  open,
  onClose,
  onClosed,
  onLeave,
}: {
  open: boolean;
  onClose: () => void;
  onClosed: () => void;
  /** Closes it and opens this screen. */
  onLeave: (href: Href) => void;
}) {
  const { t: translate } = useTranslation();
  const active = useActiveSession();
  const setActiveSessionId = usePreferences((store) => store.setActiveSessionId);
  const { current, archived, ready } = useSessionList();

  // It rises once the sessions are read (a few milliseconds), at its real height.
  return (
    <Sheet
      visible={open && ready}
      title={translate('tabs.sessions')}
      onClose={onClose}
      onClosed={onClosed}
    >
      <SessionRows
        rows={current}
        activeId={active.id}
        onSelect={(id) => {
          if (id !== active.id && Platform.OS !== 'web') void Haptics.selectionAsync();
          setActiveSessionId(id);
          onClose();
        }}
        onEdit={(id) => onLeave(`/session/${id}`)}
      />
      <Pressable
        accessibilityRole="button"
        onPress={() => onLeave('/session/new')}
        style={(state: PressState) => styles.row(highlighted(state))}
      >
        <View style={styles.plus}>
          <Icon name="plus" size={20} />
        </View>
        <Text variant="body" style={styles.rowName}>
          {translate('sessions.new')}
        </Text>
      </Pressable>
      <Archived rows={archived} last />
    </Sheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  header: (pressed: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexShrink: 1,
    gap: theme.space.sm,
    opacity: pressed ? 0.6 : 1,
  }),
  name: { flexShrink: 1 },
  // The fill reaches past the text on both sides, without moving it.
  row: (pressed: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.lg,
    minHeight: 56,
    marginHorizontal: -theme.space.md,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: pressed ? theme.colors.wash : 'transparent',
  }),
  rowName: { flex: 1 },
  plus: { width: 20, alignItems: 'center' },
}));
