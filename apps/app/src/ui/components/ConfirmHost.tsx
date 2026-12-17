import { View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { useConfirmation } from '@/state/confirmation';

import { Button } from './Button';
import { Sheet } from './Sheet';
import { Text } from './Text';

/**
 * Asks what `confirm` asks, on Android: the system's dialog there has its own
 * colors and capitals, and can't make the button that deletes red. The no
 * comes first, as on the screens' headers; a tap outside or the back button
 * is a no too.
 */
export function ConfirmHost() {
  const question = useConfirmation((store) => store.question);
  const open = useConfirmation((store) => store.open);
  const answer = useConfirmation((store) => store.answer);
  if (question === null) return null;
  return (
    <Sheet visible={open} title={question.title} onClose={() => answer(false)}>
      {question.message ? <Text tone="graphite">{question.message}</Text> : null}
      <View style={styles.actions}>
        <Button label={question.cancelLabel} onPress={() => answer(false)} />
        <Button
          label={question.confirmLabel}
          kind={question.destructive ? 'danger' : 'primary'}
          onPress={() => answer(true)}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: theme.space.md,
    marginTop: theme.space.xl,
  },
}));
