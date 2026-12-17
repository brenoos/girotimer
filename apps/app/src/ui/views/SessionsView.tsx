import { router, usePathname } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { useActiveSession } from '@/db/DatabaseProvider';
import { LOCKUP } from '@/core/brand/lockup';
import { useOpening } from '@/state/opening';
import { usePreferences } from '@/state/preferences';
import { AccountBadge } from '@/ui/components/AccountBadge';
import { DeviceIcon } from '@/ui/components/DeviceIcon';
import { Icon, type IconName } from '@/ui/components/Icon';
import { Screen } from '@/ui/components/Screen';
import { Mark } from '@/ui/components/Mark';
import { ShortcutsMenu } from '@/ui/components/Shortcuts';
import { StickerDot } from '@/ui/components/StickerDot';
import { Text } from '@/ui/components/Text';
import { Tooltip } from '@/ui/components/Tooltip';
import { useTooltipTrigger } from '@/ui/components/tooltipTrigger';
import { useDeviceSummary } from '@/ui/deviceSummary';
import { hasKeyboard } from '@/ui/keyboard';
import { highlighted, type PressState } from '@/ui/press';
import {
  Archived,
  SessionRows,
  useSessionList,
  type SessionListRow,
} from '@/ui/sessions/SessionList';

/**
 * The sessions of the desk: `panel` is the ledger's Sessions tab on medium
 * screens; `shelf` is the left column on wide ones. (On the phone they open
 * from the session's name, in `SessionHeader`.)
 */
export function SessionsView({ layout }: { layout: 'panel' | 'shelf' }) {
  const { t: translate } = useTranslation();
  const active = useActiveSession();
  const setActiveSessionId = usePreferences((store) => store.setActiveSessionId);
  const { current, archived } = useSessionList();
  // In training no session is chosen there; choosing one goes back to the timer.
  const pathname = usePathname();
  const training = pathname === '/practice' || pathname === '/drill';

  if (layout === 'shelf') {
    return (
      <Shelf
        sessions={current}
        archived={archived}
        activeId={training ? null : active.id}
        training={training}
        onSelect={(id) => {
          setActiveSessionId(id);
          if (training) router.navigate('/');
        }}
      />
    );
  }

  return (
    <Screen
      action={
        <View style={styles.actions}>
          <IconButton
            icon="plus"
            label={translate('sessions.new')}
            onPress={() => router.push('/session/new')}
          />
        </View>
      }
      panel
    >
      <SessionRows
        rows={current}
        activeId={active.id}
        onSelect={setActiveSessionId}
        onEdit={(id) => router.push(`/session/${id}`)}
      />
      <Archived rows={archived} />
      {/* The desk without its shelf: the Training tab is reached from here. */}
      <TrainRow />
    </Screen>
  );
}

function IconButton({
  icon,
  label,
  onPress,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={(state: PressState) => styles.iconButton(highlighted(state))}
    >
      <Icon name={icon} size={22} />
    </Pressable>
  );
}

function EditButton({ row }: { row: SessionListRow }) {
  const { t: translate } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={translate('sessions.editNamed', { name: row.name })}
      onPress={() => router.push(`/session/${row.id}`)}
      style={(state: PressState) => styles.iconButton(highlighted(state))}
    >
      <Icon name="chevron" tone="graphite" size={18} />
    </Pressable>
  );
}

/** The way to the Training tab, under the sessions of the desk's panel. */
function TrainRow() {
  const { t: translate } = useTranslation();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={translate('tabs.train')}
      onPress={() => router.navigate('/practice')}
      style={(state: PressState) => styles.trainRow(highlighted(state))}
    >
      <Icon name="train" tone="graphite" size={20} />
      <Text style={styles.labels}>{translate('tabs.train')}</Text>
      <Icon name="chevron" tone="graphite" size={18} />
    </Pressable>
  );
}

/**
 * The desk's left column: the mark and the name, the sessions as a quiet list
 * (the active one on a wash, with its edit button), and at the bottom the
 * smart timer, the keyboard shortcuts and settings.
 */
function Shelf({
  sessions: rows,
  archived,
  activeId,
  training,
  onSelect,
}: {
  sessions: SessionListRow[];
  archived: SessionListRow[];
  /** None while training. */
  activeId: string | null;
  training: boolean;
  onSelect: (id: string) => void;
}) {
  const { t: translate } = useTranslation();
  const device = useDeviceSummary();
  const setSeat = useOpening((store) => store.setSeat);
  const flying = useOpening((store) => store.flying);

  return (
    <View style={styles.shelf}>
      <View style={styles.masthead}>
        <View style={styles.mastheadBrand(flying)}>
          <AboutLink>
            <View ref={setSeat} collapsable={false}>
              <Mark size={LOCKUP.mark} />
            </View>
            <Text variant="title">Giro</Text>
          </AboutLink>
        </View>
        <AccountBadge />
      </View>
      <View style={styles.shelfHeading}>
        <Text variant="caption" tone="graphite">
          {translate('tabs.sessions')}
        </Text>
        <NewSessionButton />
      </View>
      <ScrollView style={styles.shelfList} contentContainerStyle={styles.shelfListContent}>
        {rows.map((row) => {
          const selected = row.id === activeId;
          const puzzle = translate(`puzzles.${row.puzzle}`, { defaultValue: row.puzzle });
          const solvesLabel = translate('sessions.solveCount', { count: row.solveCount });
          return (
            <View key={row.id} style={styles.shelfRow(selected)}>
              <Pressable
                accessibilityRole="radio"
                aria-checked={selected}
                accessibilityLabel={`${row.name}, ${puzzle}, ${solvesLabel}`}
                onPress={() => onSelect(row.id)}
                style={(state: PressState) => styles.shelfItem(!selected && highlighted(state))}
              >
                <StickerDot color={row.color} size={14} />
                <Text
                  variant={selected ? 'bodyStrong' : 'body'}
                  numberOfLines={1}
                  style={styles.labels}
                >
                  {row.name}
                </Text>
                <Text variant="caption" tone="graphite" numberOfLines={1}>
                  {puzzle}
                </Text>
              </Pressable>
              {selected ? <EditButton row={row} /> : null}
            </View>
          );
        })}
        <View style={styles.shelfArchived}>
          <Archived rows={archived} />
        </View>
      </ScrollView>

      <View style={styles.shelfTrain}>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={translate('tabs.train')}
          aria-current={training ? 'page' : undefined}
          onPress={() => router.navigate('/practice')}
          style={(state: PressState) => styles.shelfItem(training || highlighted(state))}
        >
          <Icon name="train" tone={training ? 'ink' : 'graphite'} size={18} active={training} />
          <Text variant={training ? 'bodyStrong' : 'body'} numberOfLines={1} style={styles.labels}>
            {translate('tabs.train')}
          </Text>
        </Pressable>
      </View>
      <View style={styles.shelfFooter}>
        <FooterLink
          icon={
            <DeviceIcon
              device={device.kind}
              connected={device.connected}
              low={device.low}
              size={20}
            />
          }
          label={device.name ?? translate('bluetooth.none')}
          onPress={() => router.push('/bluetooth')}
        />
        {hasKeyboard ? (
          <ShortcutsMenu>
            {(open, toggle) => (
              <FooterLink
                icon={<Icon name="keyboard" tone="graphite" size={18} />}
                label={translate('shortcuts.title')}
                expanded={open}
                onPress={toggle}
              />
            )}
          </ShortcutsMenu>
        ) : null}
        <FooterLink
          icon={<Icon name="settings" tone="graphite" size={18} />}
          label={translate('sessions.settings')}
          onPress={() => router.push('/settings')}
        />
      </View>
    </View>
  );
}

/**
 * The mark and the name open About, as an app's name does: a quiet wash on
 * hover and the label below, nothing that moves the lockup the opening lands on.
 */
function AboutLink({ children }: { children: ReactNode }) {
  const { t: translate } = useTranslation();
  const tooltip = useTooltipTrigger();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={translate('about.open')}
      onPress={() => {
        tooltip.hide();
        router.push('/about');
      }}
      {...tooltip.handlers}
      style={(state: PressState) => styles.aboutLink(highlighted(state))}
    >
      {children}
      <Tooltip label={translate('about.open')} shown={tooltip.shown} placement="below" />
    </Pressable>
  );
}

/**
 * New session, at the top of the shelf so it never scrolls away: a "+" in
 * line with the rows' edit chevrons, named by its hover label.
 */
function NewSessionButton() {
  const { t: translate } = useTranslation();
  const tooltip = useTooltipTrigger();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={translate('sessions.new')}
      onPress={() => {
        tooltip.hide();
        router.push('/session/new');
      }}
      {...tooltip.handlers}
      style={(state: PressState) => styles.shelfEdit(highlighted(state))}
    >
      {(state: PressState) => (
        <>
          <Icon name="plus" tone={highlighted(state) ? 'ink' : 'graphite'} size={16} />
          <Tooltip label={translate('sessions.new')} shown={tooltip.shown} placement="belowEnd" />
        </>
      )}
    </Pressable>
  );
}

function FooterLink({
  icon,
  label,
  expanded,
  onPress,
}: {
  icon: ReactNode;
  label: string;
  /** It has a box over it, open or not. */
  expanded?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-expanded={expanded}
      onPress={onPress}
      style={(state: PressState) => styles.footerLink(expanded || highlighted(state))}
    >
      <View style={styles.footerIcon}>{icon}</View>
      <Text variant="body" numberOfLines={1} style={styles.footerLabel}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  actions: { flexDirection: 'row', marginRight: -11 },
  iconButton: (pressed: boolean) => ({
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.md,
    backgroundColor: pressed ? theme.colors.wash : 'transparent',
  }),
  labels: { flex: 1 },

  // Shelf (desk, wide web).
  shelf: {
    flex: 1,
    paddingTop: theme.space.xxl,
    backgroundColor: theme.colors.paper,
  },
  // The account sits right by the name. Above the list, for its label.
  masthead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.sm,
    paddingLeft: theme.space.xl,
    paddingRight: theme.space.md,
    marginBottom: theme.space.xxl - theme.space.sm,
    marginTop: -theme.space.xs,
    zIndex: 2,
  },
  // Above the list, so the "+" label can hang over the first rows.
  shelfHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: theme.space.xl,
    paddingRight: theme.space.md,
    zIndex: 1,
  },
  shelfList: { flex: 1 },
  shelfListContent: { paddingHorizontal: theme.space.md, paddingBottom: theme.space.xl },
  // The wash holds the active session and its edit button together.
  shelfRow: (selected: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: theme.radius.md,
    backgroundColor: selected ? theme.colors.wash : 'transparent',
  }),
  shelfItem: (highlighted: boolean) => ({
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.md,
    minHeight: 44,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: highlighted ? theme.colors.wash : 'transparent',
  }),
  shelfEdit: (highlighted: boolean) => ({
    padding: theme.space.sm,
    borderRadius: theme.radius.md,
    backgroundColor: highlighted ? theme.colors.wash : 'transparent',
  }),
  shelfArchived: { paddingHorizontal: theme.space.md },
  // Above the hairline of the device and settings, apart from the sessions.
  shelfTrain: { paddingHorizontal: theme.space.md, paddingBottom: theme.space.sm },
  trainRow: (pressed: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.md,
    minHeight: 56,
    marginTop: theme.space.lg,
    marginHorizontal: -theme.space.md,
    paddingHorizontal: theme.space.md,
    borderTopWidth: 1,
    borderTopColor: theme.colors.rule,
    backgroundColor: pressed ? theme.colors.wash : 'transparent',
  }),
  // Hidden while the opening's own are on their way here.
  mastheadBrand: (flying: boolean) => ({
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: LOCKUP.gap,
    opacity: flying ? 0 : 1,
  }),
  aboutLink: (highlighted: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    gap: LOCKUP.gap,
    paddingVertical: theme.space.xs,
    paddingHorizontal: theme.space.sm,
    margin: -theme.space.xs,
    marginHorizontal: -theme.space.sm,
    borderRadius: theme.radius.md,
    backgroundColor: highlighted ? theme.colors.wash : 'transparent',
  }),
  // Above the rest of the shelf, for the shortcuts' box.
  shelfFooter: {
    zIndex: 3,
    borderTopWidth: 1,
    borderTopColor: theme.colors.rule,
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.md,
    gap: theme.space.xs,
  },
  footerLink: (highlighted: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.md,
    paddingVertical: theme.space.sm,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: highlighted ? theme.colors.wash : 'transparent',
  }),
  // A long label ends in an ellipsis; the icon keeps its size.
  footerIcon: { flexShrink: 0 },
  footerLabel: { flexShrink: 1 },
}));
