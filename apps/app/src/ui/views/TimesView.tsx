import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { asc, desc, eq } from 'drizzle-orm';
import { useLiveQuery } from '@/db/firstLoad';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { StyleSheet } from 'react-native-unistyles';

import {
  DEFAULT_QUERY,
  filterSolves,
  isRefined,
  type HistoryQuery,
  type SolveFilter,
  type SortOrder,
} from '@/core/history/filter';
import { groupByDay, type DayItem, type DayName } from '@/core/history/days';
import { singleMarks } from '@/core/stats/marks';
import { useActiveSession, useDatabase, useRepository } from '@/db/DatabaseProvider';
import { sessions, type ListedSolve } from '@/db/schema';
import { useSessionSolves } from '@/db/useSessionSolves';
import { usePreferences } from '@/state/preferences';
import { useUndo } from '@/state/undo';
import { Button } from '@/ui/components/Button';
import { ChoiceGrid } from '@/ui/components/ChoiceGrid';
import { EmptyState } from '@/ui/components/EmptyState';
import { Icon } from '@/ui/components/Icon';
import { OptionList } from '@/ui/components/OptionList';
import { SearchField } from '@/ui/components/SearchField';
import { SessionHeader } from '@/ui/components/SessionHeader';
import { Sheet } from '@/ui/components/Sheet';
import { StickerDot } from '@/ui/components/StickerDot';
import { Text } from '@/ui/components/Text';
import { BrowserDataCard } from '@/ui/times/BrowserDataCard';
import { SolveCard } from '@/ui/times/SolveCard';
import { barEntering, barExiting } from '@/ui/fade';
import { maximumContentWidth, motion, space } from '@/ui/tokens';
import { highlighted, type PressState } from '@/ui/press';
import { useDocumentTitle } from '@/ui/documentTitle';
import { useToday } from '@/ui/useToday';
import { MANY_ROWS, whileWorking } from '@/ui/working';

/** Space between cards; the page margin is the column's own padding. */
const GUTTER = space.sm;
/** Cards never get narrower than this; wider screens get more columns. */
const MINIMUM_CARD_WIDTH = 96;
const PAGE = space.xl;
/** In the desk's panel the cards start where its tabs do. */
const PANEL = space.lg;

function columnsFor(width: number, margin: number): number {
  return Math.max(3, Math.floor((width - 2 * margin + GUTTER) / (MINIMUM_CARD_WIDTH + GUTTER)));
}

const SORTS: SortOrder[] = ['newest', 'oldest', 'fastest', 'slowest'];
const FILTERS: SolveFilter[] = ['all', 'plus2', 'dnf', 'commented'];
const SORT_KEYS = {
  newest: 'times.sortNewest',
  oldest: 'times.sortOldest',
  fastest: 'times.sortFastest',
  slowest: 'times.sortSlowest',
} as const;
const FILTER_KEYS = {
  all: 'times.filterAll',
  plus2: 'times.filterPlus2',
  dnf: 'times.filterDnf',
  commented: 'times.filterCommented',
} as const;

/** The solves picked while selecting, tied to the session they belong to. */
type Selection = { sessionId: string; ids: ReadonlySet<string> };

/**
 * Times of the active session as a grid of cards under the days they were
 * made, newest first. One button opens a sheet to search, sort and filter;
 * long-pressing a card (or "Select") picks several to move or delete.
 *
 * `page` is the phone tab; `panel` sits in the desk's ledger (wide web),
 * where the title and the session are already on screen. `wide` is the panel
 * along the bottom of a tablet standing up.
 */
export function TimesView({ layout, wide = false }: { layout: 'page' | 'panel'; wide?: boolean }) {
  const panel = layout === 'panel';
  const { t: translate, i18n } = useTranslation();
  const reduceMotion = useReducedMotion();
  useDocumentTitle(panel ? null : translate('tabs.times'));
  const session = useActiveSession();
  const precision = usePreferences((state) => state.precision);
  const repository = useRepository();
  const showUndo = useUndo((state) => state.show);
  const database = useDatabase();
  const [width, setWidth] = useState(0);
  const [query, setQuery] = useState<HistoryQuery>(DEFAULT_QUERY);
  const [sheet, setSheet] = useState<'refine' | 'move' | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  // Kept between selections, so the next one starts from the real height.
  const [barHeight, setBarHeight] = useState(BAR_HEIGHT);
  const [barMeasured, setBarMeasured] = useState(false);
  const list = useRef<FlashListRef<DayItem<ListedSolve>>>(null);
  // Where the list is, to know whether a selection begins at its end.
  const scroll = useRef({ offset: 0, viewport: 0, content: 0 });
  const followEnd = useRef(false);

  // Oldest first; `filterSolves` puts them in the order chosen.
  const { data } = useSessionSolves(session.id);
  const { data: allSessions } = useLiveQuery(
    database
      .select()
      .from(sessions)
      .where(eq(sessions.archived, false))
      .orderBy(desc(sessions.pinned), asc(sessions.sort), asc(sessions.createdAt)),
  );
  // Solves move only between sessions of the same puzzle: a 3x3 time in a
  // 2x2 session would skew its averages, records and charts.
  const otherSessions = allSessions.filter(
    (other) => other.id !== session.id && other.puzzle === session.puzzle,
  );

  const shown = useMemo(() => filterSolves(data, query, precision), [data, query, precision]);
  const narrowed = query.text.trim() !== '' || query.filter !== 'all';
  const refined = narrowed || isRefined(query);
  // Sorted by time, a day means nothing: the cards run on without headings.
  const today = useToday();
  const byDate = query.sort === 'newest' || query.sort === 'oldest';
  const items = useMemo<DayItem<ListedSolve>[]>(
    () =>
      byDate
        ? groupByDay(shown, today)
        : shown.map((solve) => ({ kind: 'solve', key: solve.id, solve })),
    [shown, byDate, today],
  );
  const dayLabel = (name: DayName): string => {
    if (name.kind === 'today') return translate('times.today');
    if (name.kind === 'yesterday') return translate('times.yesterday');
    const label = new Date(name.at).toLocaleDateString(
      i18n.language,
      name.kind === 'weekday' ? { weekday: 'long' } : { dateStyle: 'medium' },
    );
    return label.charAt(0).toLocaleUpperCase(i18n.language) + label.slice(1);
  };

  // Best single in blue, worst (non-DNF, from five solves) in red, over the
  // whole session whatever the filter.
  const marks = useMemo(() => singleMarks(data), [data]);

  // A selection made in another session doesn't carry over.
  const selecting = selection !== null && selection.sessionId === session.id;
  const selectedIds = useMemo(
    () =>
      selecting ? data.filter((solve) => selection.ids.has(solve.id)).map((solve) => solve.id) : [],
    [data, selecting, selection],
  );

  const startSelecting = (first?: string) => {
    if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const { offset, viewport, content } = scroll.current;
    followEnd.current = viewport > 0 && content - offset - viewport <= END_REACH;
    setBarMeasured(false);
    setSelection({ sessionId: session.id, ids: new Set(first ? [first] : []) });
  };
  const toggle = (id: string) => {
    if (!selecting) return;
    const ids = new Set(selection.ids);
    if (ids.has(id)) ids.delete(id);
    else ids.add(id);
    setSelection({ sessionId: session.id, ids });
  };
  const selectAll = () =>
    setSelection({ sessionId: session.id, ids: new Set(shown.map((solve) => solve.id)) });
  const stopSelecting = () => setSelection(null);

  // A selection begun at the end of the list (a long press on the last row)
  // stays at the end as the list grows to clear the bar: once with the height
  // the bar had last time, and again if it turns out to be another.
  useEffect(() => {
    if (!selecting || !followEnd.current) return;
    list.current?.scrollToEnd({ animated: !reduceMotion });
    if (barMeasured) followEnd.current = false;
  }, [selecting, barHeight, barMeasured, reduceMotion]);

  /** What a change of `count` solves says while it works; nothing when it's quick. */
  const saying = (count: number, key: string, options: Record<string, unknown> = {}) =>
    count >= MANY_ROWS ? translate(key, { ...options, count }) : null;

  const removeSelected = async () => {
    const deleted = await whileWorking(saying(selectedIds.length, 'times.deleting'), () =>
      repository.deleteSolves(selectedIds),
    );
    stopSelecting();
    if (deleted.length > 0) {
      showUndo(
        translate('times.deletedMany', { count: deleted.length }),
        () =>
          void whileWorking(saying(deleted.length, 'times.restoring'), () =>
            repository.restoreSolves(deleted),
          ),
      );
    }
  };

  /** The session chosen in the sheet: the solves move once it's gone, with the bar in sight. */
  const moveTo = useRef<string | null>(null);
  const chooseTarget = (targetId: string) => {
    moveTo.current = targetId;
    setSheet(null);
  };
  const moveChosen = () => {
    const targetId = moveTo.current;
    moveTo.current = null;
    if (targetId !== null) void moveSelected(targetId);
  };

  const moveSelected = async (targetId: string) => {
    const target = otherSessions.find((other) => other.id === targetId);
    if (!target) return;
    const places = await whileWorking(
      saying(selectedIds.length, 'times.moving', { session: target.name }),
      () => repository.moveSolves(selectedIds, targetId),
    );
    stopSelecting();
    const count = Object.keys(places).length;
    if (count > 0) {
      showUndo(
        translate('times.moved', { count, session: target.name }),
        () =>
          void whileWorking(saying(count, 'times.movingBack'), () =>
            repository.returnSolves(places),
          ),
      );
    }
  };

  const columns = width > 0 ? columnsFor(width, panel ? PANEL : PAGE) : 3;

  const countText = narrowed
    ? translate('times.shownCount', { shown: shown.length, count: data.length })
    : translate('sessions.solveCount', { count: data.length });

  const actions = selecting ? (
    <View style={styles.titleActions}>
      <Button label={translate('times.selectAll')} onPress={selectAll} />
      <Button label={translate('common.cancel')} onPress={stopSelecting} />
    </View>
  ) : data.length > 0 ? (
    <View style={styles.titleActions}>
      <Button label={translate('times.select')} onPress={() => startSelecting()} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={translate('times.refineShort')}
        onPress={() => setSheet('refine')}
        style={(state: PressState) => styles.refine(highlighted(state))}
      >
        {/* The session color says a search or filter is on; no badge needed. */}
        <Icon name="search" tone={refined ? 'blue' : 'ink'} size={22} active={refined} />
      </Pressable>
    </View>
  ) : null;

  const header = (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        {panel ? (
          // The ledger already names the panel and the shelf shows the session.
          <Text variant="caption" tone="graphite" tabular>
            {countText}
          </Text>
        ) : (
          <Text variant="display" accessibilityRole="header">
            {translate('tabs.times')}
          </Text>
        )}
        {actions}
      </View>
      {panel ? null : (
        <View style={styles.session}>
          <SessionHeader />
          {/* The headings count each day; the total only says what they don't. */}
          {narrowed || !byDate ? (
            <Text variant="caption" tone="graphite" tabular>
              {countText}
            </Text>
          ) : null}
        </View>
      )}
      {refined && !selecting ? (
        <View style={styles.clear}>
          <Button label={translate('times.clearQuery')} onPress={() => setQuery(DEFAULT_QUERY)} />
        </View>
      ) : null}
      <BrowserDataCard />
    </View>
  );

  return (
    <View style={styles.page(panel)}>
      <View
        style={styles.column(panel)}
        onLayout={(event) => {
          setWidth(event.nativeEvent.layout.width);
          scroll.current.viewport = event.nativeEvent.layout.height;
        }}
      >
        {width > 0 ? (
          <FlashList
            ref={list}
            // A new column count needs a fresh layout.
            key={columns}
            data={items}
            extraData={selectedIds}
            numColumns={columns}
            keyExtractor={(item) => item.key}
            getItemType={(item) => item.kind}
            // A day's heading takes the whole row.
            overrideItemLayout={(layout, item) => {
              layout.span = item.kind === 'day' ? columns : 1;
            }}
            scrollEventThrottle={16}
            onScroll={(event) => {
              scroll.current.offset = event.nativeEvent.contentOffset.y;
            }}
            onContentSizeChange={(_, height) => {
              scroll.current.content = height;
            }}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.content(panel, selecting ? barHeight : null)}
            ListHeaderComponent={header}
            ListEmptyComponent={
              <View style={styles.gutter}>
                {data.length === 0 ? (
                  <EmptyState
                    centered={wide}
                    title={translate('times.emptyTitle')}
                    body={translate('times.emptyBody', { session: session.name })}
                  />
                ) : (
                  <EmptyState
                    centered={wide}
                    title={translate('times.noMatchTitle')}
                    body={translate('times.noMatchBody')}
                  />
                )}
              </View>
            }
            renderItem={({ item }) =>
              item.kind === 'day' ? (
                <View style={styles.day}>
                  <Text variant="bodyStrong" accessibilityRole="header">
                    {dayLabel(item.name)}
                  </Text>
                  <Text variant="caption" tone="graphite" tabular>
                    {translate('sessions.solveCount', { count: item.count })}
                  </Text>
                </View>
              ) : (
                <View style={styles.gutter}>
                  <SolveCard
                    solve={item.solve}
                    mark={
                      item.solve.id === marks.best
                        ? 'best'
                        : item.solve.id === marks.worst
                          ? 'worst'
                          : null
                    }
                    precision={precision}
                    selected={selecting ? selectedIds.includes(item.solve.id) : undefined}
                    onPress={() =>
                      selecting ? toggle(item.solve.id) : router.push(`/solve/${item.solve.id}`)
                    }
                    // Always set: dropping it mid-press would let the release
                    // also fire onPress and undo the selection.
                    onLongPress={() =>
                      selecting ? toggle(item.solve.id) : startSelecting(item.solve.id)
                    }
                  />
                </View>
              )
            }
          />
        ) : null}
      </View>

      {selecting ? (
        <View style={styles.barAnchor} pointerEvents="box-none">
          <Animated.View
            entering={barEntering(reduceMotion, motion.quick)}
            exiting={barExiting(reduceMotion, motion.quick)}
            // Its text wraps on a narrow screen or with large text.
            onLayout={(event) => {
              setBarHeight(event.nativeEvent.layout.height);
              setBarMeasured(true);
            }}
            style={styles.bar}
          >
            <Text
              variant="body"
              tone="paper"
              tabular
              style={styles.barCount}
              accessibilityLiveRegion="polite"
            >
              {translate('times.selectedCount', { count: selectedIds.length })}
            </Text>
            <BarAction
              label={translate('times.move')}
              disabled={selectedIds.length === 0}
              onPress={() => setSheet('move')}
            />
            <BarAction
              label={translate('common.delete')}
              disabled={selectedIds.length === 0}
              onPress={() => void removeSelected()}
            />
          </Animated.View>
        </View>
      ) : null}

      <Sheet
        visible={sheet === 'refine'}
        title={translate('times.refineShort')}
        onClose={() => setSheet(null)}
      >
        <View style={styles.search}>
          <SearchField
            value={query.text}
            onChangeText={(value) => setQuery((previous) => ({ ...previous, text: value }))}
            placeholder={translate('times.search')}
            clearLabel={translate('times.clearSearch')}
          />
        </View>
        <ChoiceGrid
          title={translate('times.order')}
          columns={2}
          choices={SORTS.map((sort) => ({ value: sort, label: translate(SORT_KEYS[sort]) }))}
          value={query.sort}
          onChange={(sort) => setQuery((previous) => ({ ...previous, sort }))}
        />
        <ChoiceGrid
          title={translate('times.show')}
          columns={2}
          choices={FILTERS.map((filter) => ({
            value: filter,
            label: translate(FILTER_KEYS[filter]),
          }))}
          value={query.filter}
          onChange={(filter) => setQuery((previous) => ({ ...previous, filter }))}
        />
      </Sheet>

      <Sheet
        visible={sheet === 'move'}
        title={translate('times.moveTitle', { count: selectedIds.length })}
        onClose={() => setSheet(null)}
        onClosed={moveChosen}
      >
        {otherSessions.length > 0 ? (
          <OptionList
            role="button"
            options={otherSessions.map((other) => ({
              key: other.id,
              label: other.name,
              detail: translate(`puzzles.${other.puzzle}`, { defaultValue: other.puzzle }),
              leading: <StickerDot color={other.color} size={12} />,
              onPress: () => chooseTarget(other.id),
            }))}
          />
        ) : (
          <Text variant="body" tone="graphite" style={styles.sheetNote}>
            {translate('times.noOtherSession', {
              puzzle: translate(`puzzles.${session.puzzle}`, { defaultValue: session.puzzle }),
            })}
          </Text>
        )}
      </Sheet>
    </View>
  );
}

/** A text action on the ink selection bar. */
function BarAction({
  label,
  disabled,
  onPress,
}: {
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => styles.barAction(pressed, disabled)}
    >
      <Text variant="bodyStrong" tone="paper">
        {label}
      </Text>
    </Pressable>
  );
}

/** The selection bar with its text on one line, until it is measured. */
const BAR_HEIGHT = 48;
/** From the bar down to the end of the list: where it sits and what it covers. */
const BAR_GAP = space.md;
/** Between the last row and the bar, with the list at its end. */
const BAR_CLEARANCE = space.xl;
/** How close to its end the list counts as being there: its own resting space. */
const END_REACH = space.xxl;

const styles = StyleSheet.create((theme, runtime) => ({
  // Status bar inset outside the list, so scrolled cards are clipped below it.
  page: (panel: boolean) => ({
    flex: 1,
    backgroundColor: theme.colors.paper,
    paddingTop: panel ? 0 : runtime.insets.top,
  }),
  // One centered column, so the title and the cards share the same edges.
  // (A panel is as wide as the desk gives it.)
  column: (panel: boolean) => ({
    flex: 1,
    width: '100%',
    maxWidth: panel ? undefined : maximumContentWidth,
    alignSelf: 'center',
  }),
  // Cards carry half a gutter on each side; the list pads the rest of the margin.
  // While selecting, the end of the list clears what the bar covers (its
  // height and the gap under it), so the last row can scroll above it.
  content: (panel: boolean, barHeight: number | null) => ({
    paddingTop: PAGE,
    paddingHorizontal: (panel ? PANEL : PAGE) - GUTTER / 2,
    paddingBottom: barHeight === null ? theme.space.xxl : barHeight + BAR_GAP + BAR_CLEARANCE,
  }),
  gutter: { padding: GUTTER / 2 },
  header: {
    paddingHorizontal: GUTTER / 2,
    gap: theme.space.sm,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.space.md,
  },
  titleActions: { flexDirection: 'row', alignItems: 'center', gap: theme.space.xs },
  session: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  clear: { alignItems: 'flex-start', marginLeft: -theme.space.sm },
  search: { flexDirection: 'row', marginBottom: theme.space.xl },
  // Pulled out so the icon lines up with the cards' edge.
  refine: (pressed: boolean) => ({
    width: 44,
    height: 44,
    marginRight: -11,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.md,
    backgroundColor: pressed ? theme.colors.wash : 'transparent',
  }),
  day: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingHorizontal: GUTTER / 2,
    paddingTop: theme.space.lg,
    paddingBottom: theme.space.xs,
  },
  barAnchor: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: BAR_GAP,
    alignItems: 'center',
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.xs,
    maxWidth: 420,
    marginHorizontal: theme.space.xl,
    paddingVertical: theme.space.xs,
    paddingLeft: theme.space.lg,
    paddingRight: theme.space.xs,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.ink,
  },
  barCount: { flexShrink: 1, marginRight: theme.space.sm },
  barAction: (pressed: boolean, disabled: boolean) => ({
    paddingVertical: theme.space.sm,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.pill,
    opacity: disabled ? 0.4 : pressed ? 0.6 : 1,
  }),
  sheetNote: { marginBottom: theme.space.xl },
}));
