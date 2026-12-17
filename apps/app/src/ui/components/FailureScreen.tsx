import { reloadAppAsync } from 'expo';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { takeTab } from '@/db/tab';

import { Button } from './Button';
import { Mark } from './Mark';
import { Text } from './Text';

/**
 * Shown in place of the app when it can't go on: the database didn't open,
 * a screen broke while drawing, or (web) another tab has the database. What
 * went wrong technically goes to the console, never to the screen.
 */
export function FailureScreen({
  reason,
  error,
}: {
  reason: 'database' | 'screen' | 'tab';
  error?: Error;
}) {
  const { t: translate } = useTranslation();
  // The root layout keeps the native splash up until the first data is on
  // screen; a screen that breaks before that (ErrorBoundary) would stay hidden
  // under it for good.
  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);
  useEffect(() => {
    // React already logs what a screen throws.
    if (reason === 'database' && error) console.error(error, error.cause);
  }, [reason, error]);

  const title =
    reason === 'database'
      ? 'errors.databaseTitle'
      : reason === 'tab'
        ? 'errors.tabTitle'
        : 'errors.screenTitle';
  const body =
    reason === 'screen'
      ? 'errors.screenBody'
      : reason === 'tab'
        ? 'errors.tabBody'
        : Platform.OS === 'web'
          ? 'errors.databaseWeb'
          : 'errors.databaseNative';

  const restart = () => {
    // The other tab lets go and this one carries on by itself.
    if (reason === 'tab') takeTab();
    // A broken screen would break again at the same address: start from the timer.
    else if (Platform.OS === 'web' && reason === 'screen') window.location.assign('/');
    else void reloadAppAsync();
  };

  return (
    <View style={styles.page}>
      <View style={styles.content} accessibilityRole="alert">
        <View style={styles.mark}>
          <Mark size={56} tone="graphite" turn={2} />
        </View>
        <Text variant="title">{translate(title)}</Text>
        <Text variant="body" tone="graphite" style={styles.body}>
          {translate(body)}
        </Text>
        <View style={styles.action}>
          <Button
            label={translate(reason === 'tab' ? 'errors.useHere' : 'errors.tryAgain')}
            kind="primary"
            onPress={restart}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  page: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: theme.space.xl,
    backgroundColor: theme.colors.paper,
  },
  content: { width: '100%', maxWidth: 400 },
  mark: { marginBottom: theme.space.xl },
  body: { marginTop: theme.space.sm },
  action: { alignItems: 'flex-start', marginTop: theme.space.xl },
}));
