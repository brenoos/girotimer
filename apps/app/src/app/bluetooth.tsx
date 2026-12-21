import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, Linking, Platform, Pressable, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import type { BluetoothAvailability, FoundDevice } from '@/bluetooth/types';
import { SOLVED } from '@/core/cube/state';
import { isAppleTouchDevice } from '@/core/devices/browser';
import { formatAddress, likelyKind, type DeviceKind } from '@/core/devices/identify';
import { isGanCubeName } from '@/core/smartCube/gan';
import { LOW_BATTERY, useDevice } from '@/state/device';
import { usePreferences } from '@/state/preferences';
import { Button } from '@/ui/components/Button';
import { DeviceIcon } from '@/ui/components/DeviceIcon';
import { Icon } from '@/ui/components/Icon';
import { Mark } from '@/ui/components/Mark';
import { MenuButton } from '@/ui/components/MenuButton';
import { OptionList } from '@/ui/components/OptionList';
import { useOverlayLeave } from '@/ui/components/overlayLeave';
import { PartnerCard } from '@/ui/components/PartnerCard';
import { Screen } from '@/ui/components/Screen';
import { Text } from '@/ui/components/Text';
import { TextField } from '@/ui/components/TextField';
import { CubeSettings } from '@/ui/cube/CubeSettings';
import { CubeView } from '@/ui/cube/CubeView';
import { useCubeMotion } from '@/ui/cube/useCubeMotion';
import { alignOrientation, useCubeOrientation, useLiveCube } from '@/ui/cube/useLiveCube';
import { useDocumentTitle } from '@/ui/documentTitle';
import { hasKeyboard } from '@/ui/keyboard';
import { type PressState } from '@/ui/press';

const LIVE_CUBE = 232;
const ALIGN_CUBE = 280;

/**
 * Find, connect and forget a smart cube or timer, one of them at a time, and
 * the cube's settings while it is connected.
 */
export default function BluetoothScreen() {
  const { t: translate } = useTranslation();
  const leave = useOverlayLeave();
  const needsAddress = useDevice((store) => store.needsAddress);
  const connectedCube = useDevice((store) => store.status === 'connected' && store.kind === 'cube');
  const [aligning, setAligning] = useState(false);

  useEffect(() => {
    void useDevice.getState().checkAvailability();
    // Bluetooth turned on from Control Center or the notification shade, or the
    // permission answered: the search shows without leaving the screen.
    const stopWatching = useDevice.getState().watchAvailability();
    // Back from the system's settings (Location, a permission), look again.
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') void useDevice.getState().checkAvailability();
    });
    return () => {
      stopWatching();
      subscription.remove();
      useDevice.getState().stopSearch();
    };
  }, []);

  const close = () =>
    leave(() => (router.canGoBack() ? router.back() : router.replace('/settings')));

  if (needsAddress) return <Address device={needsAddress} />;
  if (aligning && connectedCube) return <Align onClose={() => setAligning(false)} />;
  return (
    <Screen
      title={translate('bluetooth.title')}
      action={<Button label={translate('common.done')} onPress={close} />}
      sheet
    >
      <Devices onAlign={() => setAligning(true)} />
    </Screen>
  );
}

function Devices({ onAlign }: { onAlign: () => void }) {
  const { t: translate } = useTranslation();
  useDocumentTitle(translate('bluetooth.title'));
  const status = useDevice((store) => store.status);
  const kind = useDevice((store) => store.kind);
  const error = useDevice((store) => store.error);
  const device = useDevice((store) => store.device);
  const bluetoothOff = useDevice((store) => store.availability === 'off');
  const savedCube = usePreferences((store) => store.smartCube);
  const smartTimer = usePreferences((store) => store.smartTimer);
  // A connected cube is let go of before it is forgotten: meanwhile it is
  // already gone from here, or its settings would jump down and then vanish.
  const [forgettingCube, setForgettingCube] = useState(false);
  const smartCube = forgettingCube ? null : savedCube;
  const { connect, disconnect } = useDevice.getState();
  const connected = status === 'connected';
  const cubeConnected = connected && kind === 'cube';

  const forget = async (of: DeviceKind) => {
    if (of === 'cube') setForgettingCube(true);
    try {
      await useDevice.getState().forget(of);
    } finally {
      if (of === 'cube') setForgettingCube(false);
    }
  };

  const remembered = (
    [
      ['cube', smartCube],
      ['timer', smartTimer],
    ] as const
  ).filter(
    (pair): pair is readonly [DeviceKind, FoundDevice] =>
      pair[1] !== null && !(connected && kind === pair[0]),
  );

  return (
    <>
      {/* First on the screen: with it off nothing below can connect. */}
      {bluetoothOff ? <BluetoothOff /> : null}
      {cubeConnected ? <ConnectedCube onAlign={onAlign} /> : null}
      {connected && kind === 'timer' ? (
        <View style={styles.device}>
          <Mark size={56} tone="bluetooth" />
          <Text variant="title" style={styles.deviceName}>
            {device?.name}
          </Text>
          <Text variant="body" tone="graphite">
            {translate('bluetooth.connected')}
          </Text>
        </View>
      ) : null}
      {connected && kind ? (
        <View style={styles.pills}>
          {kind === 'cube' ? (
            <Pill
              label={translate('bluetooth.alignShort')}
              hint={translate('bluetooth.alignDetail')}
              onPress={onAlign}
            />
          ) : null}
          <Pill label={translate('bluetooth.disconnect')} onPress={() => void disconnect()} />
          <Pill
            label={translate('bluetooth.forget')}
            hint={translate(kind === 'cube' ? 'bluetooth.forgetCube' : 'bluetooth.forgetTimer')}
            destructive
            onPress={() => void forget(kind)}
          />
        </View>
      ) : null}
      {/* Only with the cube in the hand: there they can be tried. */}
      {cubeConnected ? <CubeSettings /> : null}

      {/* With Bluetooth off its block already says what to do. */}
      {!connected && remembered.length === 0 && !bluetoothOff ? (
        <Text variant="body" tone="graphite" style={styles.intro}>
          {translate('bluetooth.intro')}
        </Text>
      ) : null}
      {remembered.length > 0 ? (
        <View style={styles.known}>
          <Text variant="bodyStrong" tone="graphite" style={styles.knownTitle}>
            {translate('bluetooth.yourDevices')}
          </Text>
          {remembered.map(([of, known], index) => (
            <KnownDevice
              key={of}
              of={of}
              name={known.name}
              first={index === 0}
              detail={
                status === 'connecting' && device?.id === known.id
                  ? translate(of === 'cube' ? 'bluetooth.connectingCube' : 'bluetooth.connecting')
                  : translate(
                      connected
                        ? hasKeyboard
                          ? 'bluetooth.clickToSwitch'
                          : 'bluetooth.tapToSwitch'
                        : hasKeyboard
                          ? 'bluetooth.clickToConnect'
                          : 'bluetooth.tapToConnect',
                    )
              }
              onConnect={() => void connect(known)}
              onForget={() => void forget(of)}
            />
          ))}
        </View>
      ) : null}

      {error ? (
        <Text variant="caption" tone="danger" style={styles.error} accessibilityLiveRegion="polite">
          {translate(`bluetooth.errors.${error}`)}
        </Text>
      ) : null}
      <Search switching={connected} />
      {/* Where to buy a cube or a timer, after everything about the person's own. */}
      <PartnerCard />
    </>
  );
}

/**
 * A device used before: the row connects it, and the cross at its end opens
 * a menu whose one action forgets it, so it isn't forgotten by a slip.
 */
function KnownDevice({
  of,
  name,
  detail,
  first,
  onConnect,
  onForget,
}: {
  of: DeviceKind;
  name: string;
  detail: string;
  first: boolean;
  onConnect: () => void;
  onForget: () => void;
}) {
  const { t: translate } = useTranslation();
  // The whole row lights up, the cross included, so it reads as one thing.
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [crossActive, setCrossActive] = useState(false);
  return (
    <View style={styles.knownRow(hovered || pressed || crossActive)}>
      {first ? null : <View style={styles.knownRule} />}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${detail}`}
        onPress={onConnect}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        style={styles.knownMain}
      >
        <DeviceIcon device={of} connected={false} size={22} />
        <View style={styles.knownLabels}>
          <Text variant="body" numberOfLines={1}>
            {name}
          </Text>
          <Text variant="caption" tone="graphite">
            {detail}
          </Text>
        </View>
      </Pressable>
      <MenuButton
        label={translate('bluetooth.forgetNamed', { name })}
        icon="close"
        bare
        onActiveChange={setCrossActive}
        actions={[
          {
            key: 'forget',
            label: translate(of === 'cube' ? 'bluetooth.forgetCube' : 'bluetooth.forgetTimer'),
            destructive: true,
            onPress: onForget,
          },
        ]}
      />
    </View>
  );
}

/** A short action under the connected device, a word long. */
function Pill({
  label,
  hint,
  destructive = false,
  onPress,
}: {
  label: string;
  /** Said aloud after the word, where the word alone isn't enough. */
  hint?: string;
  destructive?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      hitSlop={{ top: 4, bottom: 4 }}
      onPress={onPress}
      style={(state: PressState) => styles.pill(state.pressed, !!state.hovered)}
    >
      <Text variant="bodyStrong" tone={destructive ? 'danger' : 'ink'}>
        {label}
      </Text>
    </Pressable>
  );
}

/** The cube in the hand, live. */
function ConnectedCube({ onAlign }: { onAlign: () => void }) {
  const { t: translate } = useTranslation();
  const motion = useLiveCube();
  const orientation = useCubeOrientation();
  const name = useDevice((store) => store.device?.name);
  const battery = useDevice((store) => store.battery);
  const address = usePreferences((store) => store.smartCube?.address);
  // On the web it has to be typed, so the app that finds it out shows it.
  const shown = Platform.OS !== 'web' && address && name && isGanCubeName(name);
  return (
    <View style={styles.device}>
      <CubeView
        motion={motion}
        orientation={orientation}
        size={LIVE_CUBE}
        label={translate('bluetooth.liveCube')}
      />
      <Text variant="title" style={styles.deviceName}>
        {name}
      </Text>
      <Text
        variant="body"
        tone={battery !== null && battery < LOW_BATTERY ? 'danger' : 'graphite'}
        tabular
      >
        {battery === null
          ? translate('bluetooth.connected')
          : translate('bluetooth.connectedBattery', { percent: battery })}
      </Text>
      {shown ? (
        <Text variant="caption" tone="graphite" tabular selectable>
          {translate('bluetooth.address', { address: formatAddress(address) })}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * The device's Bluetooth is off: a block of its own with a sign, so it is seen
 * before the devices that can't be reached. Android opens the system's switch;
 * iOS has no way to it from an app.
 */
function BluetoothOff() {
  const { t: translate } = useTranslation();
  return (
    <View style={styles.off} accessibilityLiveRegion="polite">
      <View style={styles.offSign}>
        <Icon name="warning" size={20} />
      </View>
      <View style={styles.offWords}>
        <Text variant="bodyStrong">{translate('bluetooth.offTitle')}</Text>
        <Text variant="body" tone="graphite">
          {translate('bluetooth.off')}
        </Text>
        {Platform.OS === 'android' ? (
          <View style={styles.offAction}>
            <Button
              label={translate('androidBluetooth.openBluetoothSettings')}
              onPress={() => openAndroidSettings('BLUETOOTH_SETTINGS')}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** What keeps a search from starting and, where the system has one, the way past it. */
type Obstacle = { message: string; action?: { label: string; open: () => void } };

/** One of Android's settings screens, or the app's own where that one doesn't open. */
const openAndroidSettings = (screen: string) =>
  void Linking.sendIntent(`android.settings.${screen}`).catch(() => Linking.openSettings());

/** The app's page in the system's settings; a browser has none. */
const appSettings: Obstacle['action'] =
  Platform.OS === 'web'
    ? undefined
    : { label: 'bluetooth.openSettings', open: () => void Linking.openSettings() };

/** Its texts are keys of `src/i18n`. */
function obstacleOf(availability: BluetoothAvailability | null): Obstacle | null {
  switch (availability) {
    case 'unsupported':
      if (Platform.OS !== 'web') return { message: 'bluetooth.unsupported' };
      // On an iPhone "use Chrome" is no way forward: Chrome there has none either.
      if (isAppleTouchDevice(navigator)) return { message: 'bluetooth.unsupportedAppleWeb' };
      return { message: 'bluetooth.unsupportedWeb' };
    case 'unauthorized':
      return { message: 'bluetooth.unauthorized', action: appSettings };
    case 'locationDenied':
      return { message: 'androidBluetooth.locationDenied', action: appSettings };
    case 'locationOff':
      return {
        message: 'androidBluetooth.locationOff',
        action: {
          label: 'androidBluetooth.openLocationSettings',
          open: () => openAndroidSettings('LOCATION_SOURCE_SETTINGS'),
        },
      };
    // Off is said at the top of the screen, by `BluetoothOff`; null is not known yet.
    case 'off':
    case 'ready':
    case null:
      return null;
  }
}

/** Looking for devices: a list on phones, the browser's chooser on the web. */
function Search({ switching }: { switching: boolean }) {
  const { t: translate } = useTranslation();
  const availability = useDevice((store) => store.availability);
  const status = useDevice((store) => store.status);
  const searching = useDevice((store) => store.searching);
  const found = useDevice((store) => store.found);
  const current = useDevice((store) => store.device);
  const choosesDevice = useDevice((store) => store.choosesDevice);
  const smartCube = usePreferences((store) => store.smartCube);
  const smartTimer = usePreferences((store) => store.smartTimer);
  const [looking, setLooking] = useState(false);
  const { search, stopSearch, connect } = useDevice.getState();

  if (availability === 'off') return null;
  const obstacle = obstacleOf(availability);
  if (obstacle) {
    const { message, action } = obstacle;
    return (
      <View style={styles.notice}>
        <Text variant="body" tone="graphite">
          {translate(message)}
        </Text>
        {action ? (
          <View style={styles.leading}>
            <Button label={translate(action.label)} onPress={action.open} />
          </View>
        ) : null}
      </View>
    );
  }

  const start = () => {
    setLooking(true);
    void search();
  };
  // What is already on the screen, connected or remembered, isn't listed again.
  const others = found.filter(
    ({ id }) => id !== smartCube?.id && id !== smartTimer?.id && !(switching && id === current?.id),
  );

  return (
    <View>
      {searching && !choosesDevice ? (
        <View style={styles.searching}>
          <Text
            variant="body"
            tone="graphite"
            style={styles.searchingText}
            accessibilityLiveRegion="polite"
          >
            {translate('bluetooth.searching')}
          </Text>
          <Button label={translate('bluetooth.stop')} onPress={stopSearch} />
        </View>
      ) : (
        <View style={switching ? styles.leadingPlain : styles.leading}>
          <Button
            label={translate(
              switching
                ? 'bluetooth.switchDevice'
                : choosesDevice
                  ? 'bluetooth.choose'
                  : 'bluetooth.search',
            )}
            kind={switching ? 'plain' : 'primary'}
            onPress={start}
          />
        </View>
      )}
      {looking && others.length > 0 ? (
        <OptionList
          role="button"
          options={others.map((device) => {
            const kind = likelyKind(device.name);
            return {
              key: device.id,
              label: device.name,
              detail:
                status === 'connecting' && current?.id === device.id
                  ? translate(kind === 'cube' ? 'bluetooth.connectingCube' : 'bluetooth.connecting')
                  : kind
                    ? translate(`bluetooth.kinds.${kind}`)
                    : undefined,
              leading:
                kind === null ? (
                  <Icon name="bluetooth" tone="graphite" size={20} />
                ) : (
                  <DeviceIcon device={kind} connected={false} size={22} />
                ),
              onPress: () => void connect(device),
            };
          })}
        />
      ) : null}
      <Text variant="caption" tone="graphite">
        {translate(switching ? 'bluetooth.switchNote' : 'bluetooth.models')}
      </Text>
    </View>
  );
}

/** The cube's drawing and the cube in the hand, made the same. */
function Align({ onClose }: { onClose: () => void }) {
  const { t: translate } = useTranslation();
  useDocumentTitle(translate('bluetooth.alignTitle'));
  const motion = useCubeMotion(SOLVED);
  // Listens, so there is an orientation to align with.
  useCubeOrientation();
  const done = () => {
    alignOrientation();
    void useDevice.getState().resetCube();
    onClose();
  };
  return (
    <Screen
      title={translate('bluetooth.alignTitle')}
      action={<Button label={translate('common.cancel')} onPress={onClose} />}
      sheet
    >
      <Text variant="body" tone="graphite">
        {translate('bluetooth.alignBody')}
      </Text>
      <View style={styles.alignCube}>
        <CubeView
          motion={motion}
          size={ALIGN_CUBE}
          draggable={false}
          yaw={-0.42}
          label={translate('bluetooth.solvedCube')}
        />
      </View>
      <View style={styles.rest} />
      <Button label={translate('bluetooth.alignDone')} kind="primary" onPress={done} />
    </Screen>
  );
}

/** A cube that can't be read without its address, which this device can't see. */
function Address({ device }: { device: FoundDevice }) {
  const { t: translate } = useTranslation();
  useDocumentTitle(translate('bluetooth.addressTitle'));
  const error = useDevice((store) => store.error);
  const [text, setText] = useState('');
  const [invalid, setInvalid] = useState(false);
  const { cancelAddress, connectWithAddress } = useDevice.getState();

  const submit = async () => setInvalid(!(await connectWithAddress(text)));
  const problem = invalid
    ? translate('bluetooth.addressInvalid')
    : error
      ? translate(`bluetooth.errors.${error}`)
      : null;

  return (
    <Screen
      title={device.name}
      action={<Button label={translate('common.cancel')} onPress={cancelAddress} />}
      sheet
    >
      <Text variant="body" tone="graphite" style={styles.intro}>
        {translate('bluetooth.addressBody', { name: device.name })}
      </Text>
      <TextField
        label={translate('bluetooth.addressLabel')}
        value={text}
        onChangeText={(next) => {
          setText(next);
          setInvalid(false);
        }}
        placeholder="AB:12:34:CD:56:EF"
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        spellCheck={false}
        maxLength={24}
        returnKeyType="done"
        onSubmitEditing={() => void submit()}
      />
      <Text
        variant="caption"
        tone={problem ? 'danger' : 'graphite'}
        style={styles.help}
        accessibilityLiveRegion="polite"
      >
        {problem ?? translate('bluetooth.addressHelp')}
      </Text>
      <View style={styles.leading}>
        <Button
          label={translate('bluetooth.connect')}
          kind="primary"
          onPress={() => void submit()}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create((theme) => ({
  device: { alignItems: 'center', gap: theme.space.xs, marginBottom: theme.space.xl },
  pills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: theme.space.sm,
    marginTop: -theme.space.sm,
    marginBottom: theme.space.xxl,
  },
  pill: (pressed: boolean, hovered: boolean) => ({
    minHeight: 40,
    justifyContent: 'center',
    // The three fit one line on a 375 pt phone.
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.wash,
    opacity: pressed ? 0.7 : hovered ? 0.85 : 1,
  }),
  known: { marginBottom: theme.space.xxl },
  knownTitle: { marginBottom: theme.space.xs },
  // Lit, it reaches a little past the words on both sides, so nothing sits on
  // its edge; the words stay in line with the rest of the screen.
  knownRow: (active: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.xs,
    marginHorizontal: -theme.space.md,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: active ? theme.colors.wash : 'transparent',
  }),
  // The hairline between rows keeps to the words' width.
  knownRule: {
    position: 'absolute',
    top: 0,
    left: theme.space.md,
    right: theme.space.md,
    height: 1,
    backgroundColor: theme.colors.rule,
  },
  knownMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.md,
    paddingVertical: theme.space.md,
  },
  knownLabels: { flex: 1 },
  deviceName: { marginTop: theme.space.xs, textAlign: 'center' },
  intro: { marginTop: -theme.space.md, marginBottom: theme.space.xl },
  // Search ends without a space below, in every case: what follows brings its own.
  notice: { gap: theme.space.md },
  off: {
    flexDirection: 'row',
    gap: theme.space.md,
    padding: theme.space.lg,
    marginBottom: theme.space.xl,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.wash,
  },
  // In line with the first line of the words.
  offSign: { marginTop: 2 },
  offWords: { flex: 1, gap: theme.space.xs },
  offAction: { alignItems: 'flex-start', marginTop: theme.space.sm },
  // The space its last setting leaves is taken back: the store's card has its own.
  // Buttons keep their own width, aligned to the text.
  leading: { alignItems: 'flex-start', marginBottom: theme.space.lg },
  // A button without a fill: its words line up with the rest.
  leadingPlain: {
    alignItems: 'flex-start',
    marginLeft: -theme.space.sm,
    marginBottom: theme.space.sm,
  },
  searching: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.space.md,
    marginBottom: theme.space.lg,
  },
  searchingText: { flexShrink: 1 },
  error: { marginTop: -theme.space.lg, marginBottom: theme.space.xl },
  rest: { flexGrow: 1 },
  alignCube: { alignItems: 'center', marginVertical: theme.space.xxl },
  help: { marginTop: -theme.space.md, marginBottom: theme.space.xl },
}));
