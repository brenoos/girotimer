import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { StyleSheet } from 'react-native-unistyles';

import type { ScrambleProgress } from '@/core/cube/follow';
import { scrambleRows, type PuzzleId } from '@/core/scramble';

import { useCubeSolve } from '@/state/cubeSolve';

import { Mark } from '../components/Mark';
import { Text } from '../components/Text';
import { labeled } from '../labeled';
import { fading } from '../fade';
import { motion } from '../tokens';

/**
 * Approximate advance of Manrope SemiBold glyphs, as a share of the font
 * size: letters and digits are wide, punctuation narrow.
 */
const NARROW = new Set(["'", '(', ')', ',', '/', '-']);
function widthInEms(token: string): number {
  let width = 0;
  for (const character of token) width += NARROW.has(character) ? 0.44 : 0.64;
  return width;
}

type Size = { fontSize: number; lineHeight: number; gap: number; padding: number };

/**
 * Type sizes and spacing, largest first. Short scrambles start big and
 * 6x6/7x7 dense enough to leave room for the number (`firstSize`); the last
 * two are only for a long scramble on a short screen (`maxHeight`).
 */
const DENSEST: Size = { fontSize: 11, lineHeight: 14, gap: 5, padding: 0 };
const SIZES: readonly Size[] = [
  { fontSize: 22, lineHeight: 30, gap: 10, padding: 3 },
  { fontSize: 17, lineHeight: 24, gap: 10, padding: 3 },
  { fontSize: 14, lineHeight: 19, gap: 7, padding: 1 },
  { fontSize: 12.5, lineHeight: 17, gap: 7, padding: 1 },
  { fontSize: 11.5, lineHeight: 15, gap: 6, padding: 0 },
  DENSEST,
];
const sizeAt = (index: number): Size => SIZES[index] ?? DENSEST;

/**
 * How far the moves follow the system's text size. The cells are worked out
 * here, so the type is set to its final size and the system doesn't scale it
 * again; past this a cell would hold too few moves to read the scramble.
 */
const MAX_TEXT_SCALE = 1.5;

/** Where a scramble of this length starts in SIZES. */
function firstSize(moveCount: number): number {
  if (moveCount <= 30) return 0;
  if (moveCount <= 60) return 1;
  if (moveCount <= 80) return 2;
  return 3;
}

/** Where the person is, on turns that aren't the timer's scramble (training). */
export type Following = { active: boolean; started: boolean; progress: ScrambleProgress };

/**
 * The scramble as a grid of fixed-width tokens, one per move, aligned in
 * columns. The cell fits the longest move, so square-1's "(-3,3)/" lines up
 * as well as a 3x3's "R'". Megaminx keeps its seven rows, shrinking the type
 * if a row doesn't fit. With a smart cube (`followed`), they say where the
 * person is. `roomy` (a tablet's stage, a phone lying down) sets a short
 * scramble up to this size, in two even lines (ten moves each for a 3x3), to
 * be read from further away. `paired` sets megaminx's rows two by two, where
 * there is more width than height.
 * `maxHeight` makes it denser, as far as SIZES go, where it would be taller.
 */
export function ScrambleTokens({
  scramble,
  puzzle,
  placeholder,
  followed = false,
  roomy,
  paired = false,
  maxHeight,
}: {
  scramble: string | null;
  puzzle: PuzzleId;
  placeholder: string;
  followed?: boolean | Following;
  roomy?: number;
  paired?: boolean;
  maxHeight?: number;
}) {
  const [width, setWidth] = useState(0);
  const textScale = Math.min(MAX_TEXT_SCALE, Math.max(1, useWindowDimensions().fontScale));
  const scaledAt = (index: number): Size => {
    const base = sizeAt(index);
    return {
      ...base,
      fontSize: base.fontSize * textScale,
      lineHeight: Math.round(base.lineHeight * textScale),
    };
  };
  const ownRows = scramble ? scrambleRows(scramble, puzzle) : [];
  const rows = paired
    ? ownRows.flatMap((row, index) =>
        index % 2 === 0 ? [[...row, ...(ownRows[index + 1] ?? [])]] : [],
      )
    : ownRows;
  const moves = rows.flat();
  const fixedRows = puzzle === 'minx';
  // Cells are at least 2 em wide so short moves keep an even rhythm; fixed
  // rows (megaminx) shrink to their real width to fit eleven per row.
  const longest = Math.max(fixedRows ? 1.3 : 2, ...moves.map(widthInEms));

  let sizeIndex = firstSize(moves.length);
  const inTwoLines = roomy !== undefined && !fixedRows && moves.length <= 30;
  // A long scramble on a short screen: denser, until it leaves the number its room.
  if (maxHeight && width > 0 && !fixedRows && !inTwoLines && !followed) {
    const height = ({ fontSize: candidate, gap, lineHeight: line, padding }: Size) => {
      const columnCount = Math.max(1, Math.floor(width / (Math.ceil(longest * candidate) + gap)));
      return Math.ceil(moves.length / columnCount) * (line + 2 * padding);
    };
    while (sizeIndex < SIZES.length - 1 && height(scaledAt(sizeIndex)) > maxHeight) sizeIndex += 1;
  }
  const size = scaledAt(sizeIndex);
  let { fontSize, lineHeight } = size;
  let cell = Math.ceil(longest * fontSize) + size.gap;
  const widest = Math.max(1, ...rows.map((row) => row.length));
  if (fixedRows && width > 0 && cell * widest > width) {
    cell = Math.floor(width / widest);
    fontSize = Math.max(11, Math.floor((cell - size.gap / 2) / longest));
    lineHeight = Math.round(fontSize * 1.4);
  }
  // Two even lines, as large as they fit between the normal size and `roomy`.
  const perLine = Math.ceil(moves.length / 2);
  if (inTwoLines && width > 0) {
    const fitting = Math.floor((width / perLine - size.gap) / longest);
    fontSize = Math.max(size.fontSize, Math.min(roomy, fitting));
    lineHeight = Math.round(fontSize * 1.36);
    cell = Math.ceil(longest * fontSize) + size.gap;
  }
  const fits = width > 0 ? Math.max(1, Math.floor(width / cell)) : 0;
  const columns = fixedRows ? widest : inTwoLines ? Math.min(perLine, fits) : fits;
  const text = { fontSize, lineHeight };

  return (
    <View
      style={styles.frame}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      accessibilityRole="text"
      {...labeled}
      accessibilityLabel={scramble ?? placeholder}
    >
      {!scramble ? (
        // Between scrambles: the mark, its hands a quarter turn back.
        placeholder ? (
          <Mark size={28} turn={-1} />
        ) : null
      ) : width > 0 && followed ? (
        typeof followed === 'object' ? (
          <FollowedTokens
            moves={moves}
            columns={columns}
            cell={cell}
            text={text}
            following={followed}
          />
        ) : (
          <TimerTokens moves={moves} columns={columns} cell={cell} text={text} />
        )
      ) : width > 0 ? (
        <View style={[styles.grid, { width: columns * cell }]}>
          {rows.map((row, rowIndex) => (
            <View key={rowIndex} style={styles.row}>
              {row.map((move, moveIndex) => (
                <View
                  key={moveIndex}
                  style={[styles.cell, { width: cell, paddingVertical: size.padding }]}
                >
                  <Text style={[styles.move, text]} numberOfLines={1} allowFontScaling={false}>
                    {move}
                  </Text>
                </View>
              ))}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** The box that marks a move, wider for a larger type, and room around it. */
const boxWidth = (fontSize: number) => Math.max(44, Math.round(fontSize * 1.55));
const BOX_MARGIN = 1;
const ROW_PADDING = 3;

type TokensProperties = {
  moves: readonly string[];
  columns: number;
  cell: number;
  text: { fontSize: number; lineHeight: number };
};

/** The timer's scramble, as the solve on the connected cube goes. */
function TimerTokens(properties: TokensProperties) {
  const active = useCubeSolve((store) => store.phase === 'scrambling');
  const progress = useCubeSolve((store) => store.progress);
  const started = useCubeSolve((store) => store.made.length > 0);
  return <FollowedTokens {...properties} following={{ active, started, progress }} />;
}

/**
 * The scramble as a smart cube follows it: a box on the next move, which
 * leaves behind the ones made. After a wrong turn it is red and says what
 * undoes it; half way through a half turn, what is left of it.
 */
function FollowedTokens({
  moves,
  columns,
  cell,
  text,
  following,
}: TokensProperties & { following: Following }) {
  const { active, started, progress } = following;
  const { index, half, undo } = progress;
  const marked = active && started && (index < moves.length || undo !== null);
  const current = Math.min(index, moves.length - 1);
  const rowHeight = text.lineHeight + 2 * ROW_PADDING;
  const left = (current % columns) * cell;
  const top = Math.floor(current / columns) * rowHeight + BOX_MARGIN;

  const placeStyle = useAnimatedStyle(() => ({
    opacity: withTiming(marked ? 1 : 0, { duration: motion.quick, ...fading }),
    transform: [
      { translateX: withTiming(left, { duration: motion.quick }) },
      { translateY: withTiming(top, { duration: motion.quick }) },
    ],
  }));

  return (
    <View style={{ width: columns * cell }}>
      <Animated.View style={[styles.place, placeStyle]}>
        <View
          style={styles.box(boxWidth(text.fontSize), rowHeight - 2 * BOX_MARGIN, undo !== null)}
        />
      </Animated.View>
      <View style={styles.row}>
        {moves.map((move, moveIndex) => {
          const here = marked && moveIndex === current;
          const tone = !here
            ? started && moveIndex < index
              ? 'done'
              : 'plain'
            : undo !== null
              ? 'wrong'
              : 'next';
          return (
            <View key={moveIndex} style={[styles.followedCell, { width: cell }]}>
              <Text
                style={styles.followed(tone, text.fontSize, text.lineHeight)}
                numberOfLines={1}
                allowFontScaling={false}
              >
                {here && undo !== null ? undo : here && half ? move[0] : move}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  frame: { width: '100%', alignItems: 'center', minHeight: 72, justifyContent: 'center' },
  grid: { flexDirection: 'column' },
  row: { flexDirection: 'row', flexWrap: 'wrap' },
  place: { position: 'absolute', left: 0, top: 0 },
  box: (width: number, height: number, wrong: boolean) => ({
    width,
    height,
    borderRadius: 10,
    borderWidth: wrong ? 2 : 0,
    borderColor: theme.colors.danger,
    backgroundColor: wrong ? theme.colors.dnfFill : theme.colors.ink,
  }),
  followedCell: { paddingVertical: ROW_PADDING },
  followed: (tone: 'plain' | 'done' | 'next' | 'wrong', fontSize: number, lineHeight: number) => ({
    width: boxWidth(fontSize),
    textAlign: 'center',
    fontFamily: theme.fonts.semibold,
    fontSize,
    lineHeight,
    letterSpacing: 0.2,
    color: {
      plain: theme.colors.ink,
      done: theme.colors.markQuiet,
      next: theme.colors.paper,
      wrong: theme.colors.danger,
    }[tone],
  }),
  cell: { alignItems: 'flex-start' },
  move: {
    fontFamily: theme.fonts.semibold,
    letterSpacing: 0.2,
    color: theme.colors.ink,
  },
}));
