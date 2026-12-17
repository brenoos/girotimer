import { Alert, Platform } from 'react-native';

import { useConfirmation, type Question } from '@/state/confirmation';

/**
 * Native alert on iOS, the app's own sheet on Android (`ConfirmHost`),
 * `window.confirm` on web. Resolves true to proceed.
 */
export function confirm({
  title,
  message,
  confirmLabel,
  cancelLabel,
  destructive = false,
}: Question): Promise<boolean> {
  if (Platform.OS === 'web') {
    return Promise.resolve(window.confirm(message ? `${title}\n\n${message}` : title));
  }
  if (Platform.OS === 'android') {
    return useConfirmation
      .getState()
      .ask({ title, message, confirmLabel, cancelLabel, destructive });
  }
  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: cancelLabel, style: 'cancel', onPress: () => resolve(false) },
      {
        text: confirmLabel,
        style: destructive ? 'destructive' : 'default',
        onPress: () => resolve(true),
      },
    ]);
  });
}
