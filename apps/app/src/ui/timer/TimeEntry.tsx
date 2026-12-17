import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Keyboard, Platform, Pressable, TextInput, useWindowDimensions, View } from 'react-native';
import { StyleSheet, withUnistyles } from 'react-native-unistyles';

import { formatDuration, parseTimeInput } from '@/core/format/time';
import { numberForHeight } from '@/core/timer/numberSize';
import { hasKeyboard } from '@/ui/keyboard';

import { Button } from '../components/Button';
import { Keycap } from '../components/Keycap';
import { Text } from '../components/Text';
import { size as sizes, type as typeScale } from '../tokens';
import { breakpoints } from '../unistyles';
import { TIME_ENTRY_ID, useTimeEntryFocus } from './timeEntryFocus';

const ThemedInput = withUnistyles(TextInput, (theme) => ({
  placeholderTextColor: theme.colors.graphite,
  selectionColor: theme.colors.ink,
  cursorColor: theme.colors.ink,
}));

/** "23:59:59.999" */
const MAX_LENGTH = 12;
/** Height of the row under the preview: the actions, or Save. */
export const ENTRY_ACTIONS_HEIGHT = 44;

/** The last result and the row under it, with the gaps between them. */
const UNDER_HEIGHT = 34 + ENTRY_ACTIONS_HEIGHT + 16;
/** Lower than this, they don't fit under the number. */
const ONE_LINE_HEIGHT = 180;
/** What they take at its sides then. */
const SIDE_WIDTH = 132;

/** Width of a typed time, as a share of the type size: digits are wide, separators narrow. */
function widthInEms(text: string): number {
  let width = 0;
  for (const character of text) width += /\d/.test(character) ? 0.62 : 0.28;
  return width;
}

/**
 * The number as a field, for times measured elsewhere. What is typed shows as
 * typed, with the time it makes underneath. Saving empties the field at once,
 * ready for the next one: on a computer the field always has the focus, so a
 * session is digits, Enter, digits, Enter.
 *
 * Between times, the line underneath has the last result and the row below
 * it has its actions, when it was made just now (`actions` is null otherwise).
 *
 * On a phone lying down the keyboard leaves one line: what goes under the field
 * goes to its sides.
 */
export function TimeEntry({
  text,
  onChangeText,
  onSave,
  onEditing,
  waiting,
  last,
  actions,
  stage,
  lying = false,
}: {
  text: string;
  onChangeText: (text: string) => void;
  /** False when there's nothing to save it with yet, so the text stays. */
  onSave: (ms: number) => boolean;
  /** The phone's keyboard came up or left. */
  onEditing: (editing: boolean) => void;
  /** No scramble yet. */
  waiting: boolean;
  /** The last result, or null before the first. */
  last: { text: string; best: boolean } | null;
  actions: ReactNode | null;
  stage: boolean;
  lying?: boolean;
}) {
  const { t: translate } = useTranslation();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [{ width, height }, setRoom] = useState({ width: 0, height: 0 });
  const { width: windowWidth } = useWindowDimensions();
  const screenFocused = useIsFocused();
  const change = (next: string) => {
    setProblem(null);
    onChangeText(next.replace(/[^\d.,:]/g, '').slice(0, MAX_LENGTH));
  };

  useTimeEntryFocus(input, screenFocused, () => change(''));

  const save = () => {
    if (!text) return;
    const ms = parseTimeInput(text);
    if (ms === null) setProblem(translate('typing.invalid'));
    else if (!onSave(ms)) setProblem(translate('timer.generating'));
    else {
      change('');
      // A tap on Save may have taken the focus, and the phone's keyboard with it.
      input.current?.focus();
    }
  };

  // Leaving the screen or the mode with the keyboard up.
  const leave = useRef(onEditing);
  useEffect(() => {
    leave.current = onEditing;
  });
  useEffect(() => () => leave.current(false), []);

  // Android's back button puts the keyboard away and leaves the field focused: let it go, so
  // what the keyboard covered comes back.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const subscription = Keyboard.addListener('keyboardDidHide', () => {
      if (input.current?.isFocused()) input.current.blur();
    });
    return () => subscription.remove();
  }, []);

  // Thousandths only when they were typed.
  const typedMs = parseTimeInput(text);
  const typed = typedMs === null ? ' ' : formatDuration(typedMs, typedMs % 10 === 0 ? 2 : 3);
  const inOneLine = lying && height > 0 && height < ONE_LINE_HEIGHT;
  const size = lying
    ? numberForHeight(inOneLine ? height : height - UNDER_HEIGHT, {
        largest: sizes.numberLying,
        smallest: 56,
        tight: false,
      })
    : stage
      ? windowWidth >= breakpoints.xl
        ? typeScale.timerDeskLarge
        : typeScale.timerDesk
      : windowWidth >= breakpoints.md
        ? typeScale.timerLarge
        : typeScale.timer;
  // A long time shrinks to fit, with room for the caret.
  const free = inOneLine ? width - 2 * SIDE_WIDTH : width;
  const room = width > 0 ? (free - size.fontSize * 0.1) / Math.max(1, widthInEms(text)) : 1000;
  const fontSize = Math.floor(Math.min(size.fontSize, room));

  return (
    <Pressable
      style={styles.area}
      onLayout={({ nativeEvent: { layout: frame } }) =>
        setRoom({ width: frame.width, height: frame.height })
      }
      onPress={() => {
        if (hasKeyboard || !input.current?.isFocused()) input.current?.focus();
        else input.current.blur();
      }}
      accessible={false}
      tabIndex={-1}
    >
      <ThemedInput
        ref={input}
        nativeID={TIME_ENTRY_ID}
        value={text}
        onChangeText={change}
        onSubmitEditing={save}
        onFocus={() => onEditing(!hasKeyboard)}
        onBlur={() => onEditing(false)}
        // Saving keeps the focus, for the next time.
        submitBehavior="submit"
        {...(Platform.OS === 'web' ? { blurOnSubmit: false } : null)}
        placeholder="0.00"
        // Empty, the caret would stand in the middle of the zeros.
        caretHidden={!text}
        keyboardType="decimal-pad"
        autoComplete="off"
        autoCorrect={false}
        spellCheck={false}
        // Android's keyboard would cover the whole screen lying down, with a field of its own.
        disableFullscreenUI
        allowFontScaling={false}
        accessibilityLabel={translate('typing.field')}
        style={[styles.input(size.lineHeight, size.letterSpacing), { fontSize }]}
      />
      <View style={inOneLine ? styles.atLeft : styles.line} accessibilityLiveRegion="polite">
        {problem ? (
          <Text variant="caption" tone="danger" style={styles.centered}>
            {problem}
          </Text>
        ) : text ? (
          <Text variant="statistic" tone="graphite" tabular numberOfLines={1}>
            {typed}
          </Text>
        ) : last ? (
          <Text
            variant="statistic"
            tone={last.best ? 'good' : 'ink'}
            tabular
            numberOfLines={1}
            accessibilityLabel={translate('typing.last', { time: last.text })}
          >
            {last.text}
          </Text>
        ) : null}
      </View>
      <View style={inOneLine ? styles.atRight : styles.below}>
        {!text && last && actions ? (
          actions
        ) : hasKeyboard ? (
          <Text variant="caption" tone="graphite" style={styles.centered}>
            {waiting && text ? (
              translate('timer.generating')
            ) : (
              <Trans
                i18nKey={text ? 'typing.pressEnter' : 'typing.typeAndEnter'}
                components={{ key: <Keycap /> }}
              />
            )}
          </Text>
        ) : text ? (
          <Button label={translate('common.save')} kind="primary" onPress={save} />
        ) : (
          <Text variant="caption" tone="graphite" style={styles.centered}>
            {translate('typing.tapToType')}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  area: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.space.sm,
    _web: { cursor: 'default', outlineStyle: 'none' },
  },
  input: (lineHeight: number, letterSpacing: number) => ({
    width: '100%',
    height: lineHeight,
    padding: 0,
    fontFamily: theme.fonts.semibold,
    letterSpacing,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
    color: theme.colors.ink,
    _web: { outlineStyle: 'none' },
  }),
  line: { minHeight: 34, justifyContent: 'center' },
  below: { height: ENTRY_ACTIONS_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  atLeft: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: SIDE_WIDTH,
    justifyContent: 'center',
  },
  atRight: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: SIDE_WIDTH,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  centered: { textAlign: 'center' },
}));
