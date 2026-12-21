import { useLanguageSync } from '@/i18n';

import { Manrope_400Regular } from '@expo-google-fonts/manrope/400Regular';
import { Manrope_500Medium } from '@expo-google-fonts/manrope/500Medium';
import { Manrope_600SemiBold } from '@expo-google-fonts/manrope/600SemiBold';
import { Manrope_700Bold } from '@expo-google-fonts/manrope/700Bold';
import { useFonts } from 'expo-font';
import { Stack, usePathname, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { LogBox, Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';

import { DatabaseProvider, type DatabaseState } from '@/db/DatabaseProvider';
import { useFirstPaintSettled } from '@/db/firstLoad';
import { useNotice } from '@/state/notice';
import { useDevice } from '@/state/device';
import { useOpening } from '@/state/opening';
import { AccountSync } from '@/sync/AccountSync';
import { announceStart, useAppUpdate, useReloadForMissingCode } from '@/ui/appUpdate';
import { ConfirmHost } from '@/ui/components/ConfirmHost';
import { FailureScreen } from '@/ui/components/FailureScreen';
import { NoticeHost } from '@/ui/components/NoticeHost';
import { Opening } from '@/ui/components/Opening';
import { Overlay } from '@/ui/components/Overlay';
import { UndoNotice } from '@/ui/components/UndoNotice';
import { UpdateRequired } from '@/ui/components/UpdateRequired';
import { useDeskShape } from '@/ui/desk/shape';
import { useKeyboardNavigation } from '@/ui/keyboardNavigation';
import { useStoreUpdate, useStoreUpdateCheck } from '@/ui/storeUpdate';
import { ThemeSync } from '@/ui/ThemeSync';
import { useMayLieDown } from '@/ui/turning';

void SplashScreen.preventAutoHideAsync();
// This file's own code arrived: from here a file that fails is the app's to handle.
announceStart();

// A modal route opened directly (a link, a reload) still has the app under
// it, so closing it lands on the tabs and the web overlay dims the real page.
export const unstable_settings = { anchor: '(tabs)' };

// expo-router's tab view runs a zero-length native-driver animation on every
// tab change, even with animations off, and React Native warns that nobody
// listens to its value updates. Harmless, and not configurable from here.
LogBox.ignoreLogs(['Sending `onAnimatedValueUpdate` with no listeners registered']);

/** Expo Router shows this when the layout or any screen throws while drawing. */
export function ErrorBoundary({ error }: ErrorBoundaryProps) {
  // Web: a screen of a version the server no longer has. The page loads the new one.
  const reloading = useReloadForMissingCode(error);
  if (reloading) return null;
  return <FailureScreen reason="screen" error={error} />;
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
  });
  const { t: translate } = useTranslation();
  useLanguageSync();
  useKeyboardNavigation();

  return (
    <GestureHandlerRootView style={styles.root}>
      <DatabaseProvider defaultSessionName={translate('sessions.defaultName')}>
        {(state) => (
          <>
            <ThemeSync accent={state.status === 'ready' ? state.session.color : 'blue'} />
            <AppShell state={state} ready={fontsLoaded || !!fontError} />
          </>
        )}
      </DatabaseProvider>
    </GestureHandlerRootView>
  );
}

function AppShell({ state, ready }: { state: DatabaseState; ready: boolean }) {
  // Navigator options and the status bar take plain values, not styles.
  const { theme } = useUnistyles();
  const { t: translate } = useTranslation();
  const visible = ready && state.status !== 'loading';

  // An error has nothing more to wait for; otherwise FirstPaint hides the
  // splash screen once the first data is on screen.
  // A newer version waiting in the store takes the whole app (src/ui/storeUpdate.ts).
  const storeUpdateRequired = useStoreUpdate((store) => store.required !== null);
  useEffect(() => {
    if (
      visible &&
      (state.status === 'error' || state.status === 'elsewhere' || storeUpdateRequired)
    ) {
      void SplashScreen.hideAsync();
    }
  }, [visible, state.status, storeUpdateRequired]);

  // Reconnect to the device used last once the app is up.
  useEffect(() => {
    if (visible) void useDevice.getState().reconnect();
  }, [visible]);

  // The desk shows notices over its stage; while a route covers the desk,
  // they show over the window, above that route.
  const deskShape = useDeskShape();
  const pathname = usePathname();
  const mayLieDown = useMayLieDown();
  // A new version (web) or update (native) is taken at a safe moment (src/core/update.ts).
  useAppUpdate(pathname);
  useStoreUpdateCheck(pathname);
  // It connects on its own when the app opens, or after a drop: say so.
  const connectedKind = useDevice((store) => (store.status === 'connected' ? store.kind : null));
  const showNotice = useNotice((store) => store.show);
  // Not over the screen that is showing it.
  const onBluetooth = useRef(false);
  useEffect(() => {
    onBluetooth.current = pathname === '/bluetooth';
  }, [pathname]);
  const announced = useRef<typeof connectedKind>(null);
  useEffect(() => {
    // Not again when only the language changes.
    if (announced.current === connectedKind) return;
    announced.current = connectedKind;
    if (connectedKind && !onBluetooth.current)
      showNotice('bluetooth', translate(`notice.connected.${connectedKind}`));
  }, [connectedKind, showNotice, translate]);

  const covered = !/^\/(history|stats|sessions|practice)?$/.test(pathname);
  const onDesk = deskShape !== 'none' && !covered;
  // A modal route keeps the frame it opened in, whatever the tablet does next.
  const framing = useRef(new Map<string, boolean>());
  const framedFor = (key: string) => {
    if (!framing.current.has(key))
      framing.current.set(key, Platform.OS !== 'web' && deskShape === 'wide');
    return framing.current.get(key) === true;
  };
  // On the desk the timer's stage shows the notices; the training's page has none.
  const timerOnDesk = onDesk && pathname !== '/practice';

  if (!visible) return null;

  // Native: the system's page sheet. Web, and a tablet lying down: the page
  // stays rendered under the route, which draws its own panel over it
  // (ui/components/OverlayFrame.tsx), a column on the right of the desk.
  const framedModal = {
    presentation: 'transparentModal',
    contentStyle: { backgroundColor: 'transparent' },
    // The frame plays its own entrance.
    animation: Platform.OS === 'web' ? undefined : 'none',
  } as const;
  const modal =
    Platform.OS === 'web'
      ? () => framedModal
      : ({ route }: { route: { key?: string; name: string } }) =>
          framedFor(route.key ?? route.name) ? framedModal : ({ presentation: 'modal' } as const);

  const page = Platform.OS === 'web' ? {} : ({ presentation: 'fullScreenModal' } as const);

  if (state.status === 'error') {
    return <FailureScreen reason="database" error={state.error} />;
  }
  if (state.status === 'elsewhere') return <FailureScreen reason="tab" />;
  if (storeUpdateRequired) return <UpdateRequired />;

  return (
    <FirstPaint onDesk={onDesk}>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        // Modal routes sit in an Overlay (web: an animated panel; native: as
        // is). It wraps the route from outside, so the screen itself can use
        // useOverlayLeave / useOverlayEntered.
        screenLayout={({ route, children }) => {
          const title = overlayTitle(route.name, route.params);
          return title ? (
            <Overlay title={translate(title)} framed={framedFor(route.key ?? route.name)}>
              {children}
            </Overlay>
          ) : (
            children
          );
        }}
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.colors.paper },
          // iOS asks each screen: a sheet wouldn't follow a theme picked in Settings.
          statusBarStyle: theme.scheme === 'dark' ? 'light' : 'dark',
          // The app may turn (app.json); on a phone only the timer does.
          orientation: mayLieDown ? 'default' : 'portrait',
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="settings" options={modal} />
        <Stack.Screen name="bluetooth" options={modal} />
        <Stack.Screen name="smart-timer" options={modal} />
        <Stack.Screen name="account" options={modal} />
        <Stack.Screen name="session/[id]" options={modal} />
        <Stack.Screen name="solve/[id]" options={modal} />
        <Stack.Screen name="share" options={modal} />
        <Stack.Screen name="cases/[name]" options={modal} />
        <Stack.Screen name="about" options={modal} />
        <Stack.Screen name="licenses" options={modal} />
        <Stack.Screen name="privacy" options={modal} />
        <Stack.Screen name="terms" options={modal} />
        {/* A page of its own, over the sheet it comes from. */}
        <Stack.Screen name="drill" options={page} />
      </Stack>
      <UndoNotice />
      {timerOnDesk ? null : <NoticeHost />}
      {Platform.OS === 'android' ? <ConfirmHost /> : null}
      <AccountSync />
    </FirstPaint>
  );
}

/** The name of a modal route's panel, for screen readers; null for other routes. */
function overlayTitle(name: string, params: object | undefined): string | null {
  switch (name) {
    case 'settings':
      return 'settings.title';
    case 'bluetooth':
      return 'bluetooth.title';
    case 'account':
      return 'account.title';
    case 'session/[id]':
      return (params as { id?: string } | undefined)?.id === 'new'
        ? 'sessions.new'
        : 'sessions.edit';
    case 'solve/[id]':
      return 'times.solve';
    case 'share':
      return 'share.title';
    case 'cases/[name]':
      return 'training.cases';
    case 'about':
      return 'about.title';
    case 'licenses':
      return 'licenses.title';
    case 'privacy':
      return 'privacy.title';
    case 'terms':
      return 'terms.title';
    default:
      return null;
  }
}

/**
 * Keeps the app out of sight until the first data of the screens is in (see
 * db/firstLoad.ts), so nothing shows placeholder values and then jumps: the
 * splash screen stays up on native, the mark on web. Then it appears in one
 * piece from under the mark and the name (see Opening), and only then takes
 * touches: on Android a view can be touched even while it's invisible.
 */
function FirstPaint({ children, onDesk }: { children: ReactNode; onDesk: boolean }) {
  const settled = useFirstPaintSettled();
  const opened = useOpening((store) => store.ended);
  useEffect(() => {
    if (settled) void SplashScreen.hideAsync();
  }, [settled]);
  return (
    <>
      <View style={styles.firstPaint(settled)} pointerEvents={opened ? 'auto' : 'none'}>
        {children}
      </View>
      <Opening ready={settled} seated={onDesk} />
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1 },
  firstPaint: (settled: boolean) => ({
    flex: 1,
    opacity: settled ? 1 : 0,
  }),
}));
