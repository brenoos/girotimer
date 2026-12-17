import { asc, count, desc, eq, sql } from 'drizzle-orm';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { formatDuration } from '@/core/format/time';
import { useDatabase, useRepository } from '@/db/DatabaseProvider';
import { useLiveQuery } from '@/db/firstLoad';
import { sessions, solves } from '@/db/schema';
import { useTableVersion } from '@/db/tableVersion';
import { usePreferences } from '@/state/preferences';
import { Button } from '@/ui/components/Button';
import { MenuButton } from '@/ui/components/MenuButton';
import { StickerDot } from '@/ui/components/StickerDot';
import { Text } from '@/ui/components/Text';
import { confirm } from '@/ui/confirm';
import { highlighted, type PressState } from '@/ui/press';
import type { StickerColor } from '@/ui/tokens';

export type SessionListRow = {
  id: string;
  name: string;
  puzzle: string;
  color: StickerColor;
  pinned: boolean;
  archived: boolean;
  solveCount: number;
  /** The best single in ms, with +2 applied; null before the first valid one. */
  best: number | null;
};

/**
 * Every session with its solves counted, live. It reads all the solves, so it
 * is mounted only where the list is on screen. `ready` once there is something
 * to show (or reading failed).
 */
export function useSessionList(): {
  current: SessionListRow[];
  archived: SessionListRow[];
  ready: boolean;
} {
  const database = useDatabase();
  // The solve counts come from a join, which the live query doesn't watch.
  const solvesVersion = useTableVersion('solves');
  const { data, updatedAt, error } = useLiveQuery(
    database
      .select({
        id: sessions.id,
        name: sessions.name,
        puzzle: sessions.puzzle,
        color: sessions.color,
        pinned: sessions.pinned,
        archived: sessions.archived,
        solveCount: count(solves.id),
        best: sql<number | null>`min(case ${solves.penalty}
          when 'dnf' then null
          when 'plus2' then ${solves.timeMs} + 2000
          else ${solves.timeMs} end)`,
      })
      .from(sessions)
      .leftJoin(solves, eq(solves.sessionId, sessions.id))
      .groupBy(sessions.id)
      .orderBy(desc(sessions.pinned), asc(sessions.sort), asc(sessions.createdAt)),
    [solvesVersion],
  );
  return {
    current: data.filter((session) => !session.archived),
    archived: data.filter((session) => session.archived),
    ready: updatedAt !== undefined || error !== undefined,
  };
}

/** The sessions to choose from, each with its menu. */
export function SessionRows({
  rows,
  activeId,
  onSelect,
  onEdit,
}: {
  rows: readonly SessionListRow[];
  activeId: string;
  onSelect: (id: string) => void;
  onEdit: (id: string) => void;
}) {
  return (
    <View accessibilityRole="radiogroup">
      {rows.map((row) => (
        <SessionRow
          key={row.id}
          row={row}
          selected={row.id === activeId}
          onSelect={() => onSelect(row.id)}
          onEdit={() => onEdit(row.id)}
        />
      ))}
    </View>
  );
}

/**
 * Tapping a session switches to it; the active one sits on a wash, as on the
 * desk's shelf. Each row has its menu (edit, pin, delete), so a session is
 * changed without switching to it.
 */
function SessionRow({
  row,
  selected,
  onSelect,
  onEdit,
}: {
  row: SessionListRow;
  selected: boolean;
  onSelect: () => void;
  onEdit: () => void;
}) {
  const { t: translate } = useTranslation();
  const precision = usePreferences((store) => store.precision);
  const puzzle = translate(`puzzles.${row.puzzle}`, { defaultValue: row.puzzle });
  const solvesLabel = translate('sessions.solveCount', { count: row.solveCount });
  const detail = [puzzle, solvesLabel, row.pinned ? translate('sessions.pinned') : null]
    .filter(Boolean)
    .join('   ');
  const best = row.best === null ? null : formatDuration(row.best, precision);
  const repository = useRepository();

  const remove = async () => {
    const ok = await confirm({
      title: translate('sessions.deleteTitle', { name: row.name }),
      message: translate('sessions.deleteMessage'),
      confirmLabel: translate('common.delete'),
      cancelLabel: translate('common.cancel'),
      destructive: true,
    });
    if (ok) await repository.deleteSession(row.id);
  };

  return (
    <View style={styles.rowWrap(selected)}>
      <Pressable
        accessibilityRole="radio"
        aria-checked={selected}
        accessibilityLabel={[row.name, detail, best].filter(Boolean).join(', ')}
        onPress={onSelect}
        style={(state: PressState) => styles.row(!selected && highlighted(state))}
      >
        <StickerDot color={row.color} size={20} />
        <View style={styles.labels}>
          <Text variant={selected ? 'bodyStrong' : 'body'} numberOfLines={1}>
            {row.name}
          </Text>
          <Text variant="caption" tone="graphite" tabular>
            {detail}
          </Text>
        </View>
        {best ? (
          <Text tabular tone={selected ? 'good' : 'graphite'} style={styles.best}>
            {best}
          </Text>
        ) : null}
      </Pressable>
      <MenuButton
        label={translate('sessions.optionsNamed', { name: row.name })}
        icon="more"
        actions={[
          {
            key: 'edit',
            label: translate('sessions.edit'),
            onPress: onEdit,
          },
          {
            key: 'pin',
            label: translate(row.pinned ? 'sessions.unpin' : 'sessions.pin'),
            onPress: () => void repository.updateSession(row.id, { pinned: !row.pinned }),
          },
          {
            key: 'delete',
            label: translate('sessions.delete'),
            destructive: true,
            onPress: () => void remove(),
          },
        ]}
      />
    </View>
  );
}

/** The archived sessions, folded into one line. */
export function Archived({
  rows,
  last = false,
}: {
  rows: readonly SessionListRow[];
  /** Nothing comes after it: no room left below. */
  last?: boolean;
}) {
  const { t: translate } = useTranslation();
  const repository = useRepository();
  const [shown, setShown] = useState(false);
  if (rows.length === 0) return null;
  return (
    <View style={styles.archived(last)}>
      <Pressable
        accessibilityRole="button"
        aria-expanded={shown}
        onPress={() => setShown((previous) => !previous)}
        style={(state: PressState) => styles.archivedToggle(highlighted(state))}
      >
        <Text variant="body" tone="graphite">
          {translate('sessions.archivedCount', { count: rows.length })}
        </Text>
      </Pressable>
      {shown
        ? rows.map((row) => (
            <View key={row.id} style={styles.archivedRow}>
              <StickerDot color={row.color} size={14} />
              <Text variant="body" tone="graphite" numberOfLines={1} style={styles.labels}>
                {row.name}
              </Text>
              <Button
                label={translate('sessions.restore')}
                onPress={() => void repository.updateSession(row.id, { archived: false })}
              />
            </View>
          ))
        : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  // Every row has its menu, so the times line up. The wash holds the active
  // session and its menu together, as on the shelf: the menu's button is pulled
  // out by `md`, which the padding gives back.
  rowWrap: (selected: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: -theme.space.md,
    marginRight: -theme.space.md,
    paddingRight: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: selected ? theme.colors.wash : 'transparent',
  }),
  row: (pressed: boolean) => ({
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.lg,
    minHeight: 72,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: pressed ? theme.colors.wash : 'transparent',
  }),
  labels: { flex: 1 },
  best: {
    fontFamily: theme.fonts.semibold,
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.4,
  },
  archived: (last: boolean) => ({
    marginTop: theme.space.sm,
    marginBottom: last ? 0 : theme.space.xl,
  }),
  archivedToggle: (pressed: boolean) => ({
    minHeight: 44,
    alignSelf: 'flex-start',
    justifyContent: 'center',
    marginLeft: -theme.space.md,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: pressed ? theme.colors.wash : 'transparent',
  }),
  archivedRow: { flexDirection: 'row', alignItems: 'center', gap: theme.space.md },
}));
