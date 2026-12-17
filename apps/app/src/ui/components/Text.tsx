import { Text as NativeText, type TextProps as NativeTextProperties } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import type { TypeVariant } from '../tokens';

type Tone = 'ink' | 'graphite' | 'paper' | 'good' | 'bad' | 'danger';

export type TextProperties = NativeTextProperties & {
  variant?: TypeVariant;
  tone?: Tone;
  /** Tabular figures keep numbers the same width (times, averages). */
  tabular?: boolean;
};

export function Text({
  variant = 'body',
  tone = 'ink',
  tabular = false,
  style,
  ...rest
}: TextProperties) {
  return (
    <NativeText
      {...rest}
      style={[variants[variant], tones[tone], tabular ? styles.tabular : undefined, style]}
    />
  );
}

const variants = StyleSheet.create((theme) => theme.type);

const tones = StyleSheet.create((theme) => ({
  ink: { color: theme.colors.ink },
  graphite: { color: theme.colors.graphite },
  paper: { color: theme.colors.paper },
  good: { color: theme.good.text },
  bad: { color: theme.bad.text },
  danger: { color: theme.colors.danger },
}));

const styles = StyleSheet.create({
  tabular: { fontVariant: ['tabular-nums'] },
});
