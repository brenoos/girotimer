import { router } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Platform, useWindowDimensions, View } from 'react-native';
import { StyleSheet, withUnistyles } from 'react-native-unistyles';

import { ImportError, parseImport } from '@/core/backup';

import type { Precision } from '@/core/format/time';
import { supportedLanguages, type Language } from '@/core/language';
import { languageNames } from '@/i18n';
import {
  usePreferences,
  type HoldMs,
  type ThemePreference,
  type TimeEntry,
} from '@/state/preferences';
import { useRepository } from '@/db/DatabaseProvider';
import { useAccount } from '@/state/account';
import { useAccountStatus } from '@/ui/accountStatus';
import { useDeviceSummary } from '@/ui/deviceSummary';
import { appVersion } from '@/ui/appVersion';
import { AccountRow } from '@/ui/components/AccountRow';
import { Button } from '@/ui/components/Button';
import { DeviceIcon } from '@/ui/components/DeviceIcon';
import { Mark } from '@/ui/components/Mark';
import { OptionList } from '@/ui/components/OptionList';
import { useOverlayLeave } from '@/ui/components/overlayLeave';
import { Screen } from '@/ui/components/Screen';
import { Segmented, type Segment } from '@/ui/components/Segmented';
import { Select } from '@/ui/components/Select';
import { Shortcuts } from '@/ui/components/Shortcuts';
import { Text } from '@/ui/components/Text';
import { exportData } from '@/ui/exportData';
import { pickTextFile } from '@/ui/files';
import { StoreLinks } from '@/ui/components/StoreLinks';
import { SHELF_MIN_WIDTH } from '@/ui/desk/widths';
import { useDocumentTitle } from '@/ui/documentTitle';
import { hasKeyboard } from '@/ui/keyboard';
import { afterPaint, MANY_ROWS } from '@/ui/working';

const Working = withUnistyles(ActivityIndicator, (theme) => ({ color: theme.colors.graphite }));

export default function SettingsScreen() {
  const { t: translate } = useTranslation();
  useDocumentTitle(translate('settings.title'));
  const leave = useOverlayLeave();
  const preferences = usePreferences();
  const { width } = useWindowDimensions();

  const themes: Segment<ThemePreference>[] = [
    { value: 'system', label: translate('settings.system') },
    { value: 'light', label: translate('settings.themeLight') },
    { value: 'dark', label: translate('settings.themeDark') },
  ];
  const languages = supportedLanguages.map((value: Language) => ({
    value,
    label: languageNames[value],
  }));
  const entries: Segment<TimeEntry>[] = [
    { value: 'timer', label: translate('settings.entryTimer') },
    { value: 'typing', label: translate('settings.entryTyping') },
  ];
  const holds: Segment<`${HoldMs}`>[] = [
    { value: '0', label: translate('settings.holdNone') },
    { value: '300', label: '0.3 s' },
    { value: '550', label: '0.55 s' },
  ];
  const alerts: Segment<'off' | 'on'>[] = [
    { value: 'off', label: translate('settings.alertsOff') },
    { value: 'on', label: translate('settings.alertsOn') },
  ];
  const precisions: Segment<`${Precision}`>[] = [
    { value: '2', label: '0.01' },
    { value: '3', label: '0.001' },
  ];

  const repository = useRepository();
  const { available, account, expired } = useAccount();
  const accountStatus = useAccountStatus();
  const device = useDeviceSummary();
  const { version } = appVersion();
  /**
   * Outcome of the last export or import, shown under the data actions; while
   * one is under way, what it's doing.
   */
  const [status, setStatus] = useState<{ text: string; error?: boolean; working?: boolean } | null>(
    null,
  );
  /** An export or import is under way: a press that waited for it does nothing. */
  const working = useRef(false);
  /** Says what's under way and lets it be drawn: the page stands still while it works. */
  const say = async (text: string) => {
    setStatus({ text, working: true });
    await afterPaint();
  };

  const exportAs = async (kind: 'json' | 'csv') => {
    if (working.current) return;
    working.current = true;
    try {
      await say(translate('data.exporting'));
      const count = await exportData(repository, kind);
      setStatus({ text: translate('data.exported', { count }), error: false });
    } catch {
      setStatus({ text: translate('data.exportFailed'), error: true });
    } finally {
      working.current = false;
    }
  };

  const importFile = async () => {
    if (working.current) return;
    working.current = true;
    try {
      const text = await pickTextFile();
      if (text === null) return;
      await say(translate('data.importing'));
      const parsed = parseImport(text, Date.now());
      if (parsed.solves.length >= MANY_ROWS) {
        await say(
          translate('data.importingMany', {
            solves: translate('data.solveCount', { count: parsed.solves.length }),
          }),
        );
      }
      const added = await repository.importData(parsed);
      setStatus({
        text:
          added.solves === 0 && added.sessions === 0 && added.drills === 0
            ? translate('data.nothingNew')
            : translate(added.drills > 0 ? 'data.importedDrills' : 'data.imported', {
                sessions: translate('data.sessionCount', { count: added.sessions }),
                solves: translate('data.solveCount', { count: added.solves }),
                drills: translate('data.drillCount', { count: added.drills }),
              }),
        error: false,
      });
    } catch (error) {
      const reason = error instanceof ImportError ? error.reason : 'failed';
      setStatus({ text: translate(`data.importErrors.${reason}`), error: true });
    } finally {
      working.current = false;
    }
  };

  const close = () => leave(() => (router.canGoBack() ? router.back() : router.replace('/')));

  return (
    <Screen
      title={translate('settings.title')}
      action={<Button label={translate('common.done')} onPress={close} />}
      sheet
    >
      {available ? (
        <AccountRow
          email={account && !expired ? account.email : null}
          label={account?.email ?? translate('account.signIn')}
          detail={account ? accountStatus : translate('account.summary')}
          onPress={() => router.push('/account')}
        />
      ) : null}

      <Group title={translate('settings.timer')}>
        <Segmented
          title={translate('settings.entry')}
          segments={entries}
          value={preferences.timeEntry}
          onChange={preferences.setTimeEntry}
        />
        {/* A typed time has no running time to hide. A connected smart timer has:
            while it is, it's the one that times. */}
        {preferences.timeEntry === 'timer' || device.connected ? (
          <Segmented
            title={translate('settings.runningTime')}
            segments={[
              { value: 'shown', label: translate('settings.runningTimeShown') },
              { value: 'hidden', label: translate('settings.runningTimeHidden') },
            ]}
            value={preferences.hideRunningTime ? 'hidden' : 'shown'}
            onChange={(value) => preferences.setHideRunningTime(value === 'hidden')}
          />
        ) : null}
        <Segmented
          title={translate('settings.hold')}
          segments={holds}
          value={`${preferences.holdMs}`}
          onChange={(value) => preferences.setHoldMs(Number(value) as HoldMs)}
        />
        <Segmented
          title={translate('settings.precision')}
          segments={precisions}
          value={`${preferences.precision}`}
          onChange={(value) => preferences.setPrecision(Number(value) as Precision)}
        />
        <Segmented
          title={translate('settings.inspection')}
          segments={[
            { value: 'off', label: translate('settings.inspectionOff') },
            { value: 'on', label: translate('settings.inspectionOn') },
          ]}
          value={preferences.inspection ? 'on' : 'off'}
          onChange={(value) => preferences.setInspection(value === 'on')}
        />
        {preferences.inspection ? (
          <Segmented
            title={translate('settings.inspectionVoice')}
            segments={alerts}
            value={preferences.inspectionVoice ? 'on' : 'off'}
            onChange={(value) => preferences.setInspectionVoice(value === 'on')}
          />
        ) : null}
        <OptionList
          role="button"
          options={[
            {
              key: 'bluetooth',
              label: device.name ?? translate('bluetooth.none'),
              detail: device.detail,
              leading: (
                <DeviceIcon
                  device={device.kind}
                  connected={device.connected}
                  low={device.low}
                  size={22}
                />
              ),
              onPress: () => router.push('/bluetooth'),
            },
          ]}
        />
      </Group>

      {/* Wider, they're on the shelf. */}
      {hasKeyboard && width < SHELF_MIN_WIDTH ? (
        <Group title={translate('shortcuts.title')}>
          <View style={styles.shortcuts}>
            <Shortcuts />
          </View>
        </Group>
      ) : null}

      <Group title={translate('settings.averages')}>
        <Segmented
          title={translate('settings.averages')}
          hideTitle
          segments={[
            { value: 'standard', label: translate('settings.averagesStandard') },
            { value: 'long', label: translate('settings.averagesLong') },
          ]}
          value={preferences.longAverages ? 'long' : 'standard'}
          onChange={(value) => preferences.setLongAverages(value === 'long')}
        />
      </Group>

      <Group title={translate('settings.appearance')}>
        <Segmented
          title={translate('settings.theme')}
          segments={themes}
          value={preferences.theme}
          onChange={preferences.setTheme}
        />
        <Select
          title={translate('settings.language')}
          choices={languages}
          value={preferences.language}
          onChange={preferences.setLanguage}
        />
      </Group>

      <Group title={translate('data.section')}>
        {/* What the browser may do comes first, by what it is about. */}
        {Platform.OS === 'web' && !account ? (
          <View style={styles.webHint}>
            <StoreLinks text={translate('data.webHint')} />
          </View>
        ) : null}
        <OptionList
          role="button"
          options={[
            {
              key: 'backup',
              label: translate('data.exportBackup'),
              detail: translate('data.exportBackupDetail'),
              onPress: () => void exportAs('json'),
            },
            {
              key: 'csv',
              label: translate('data.exportCsv'),
              detail: translate('data.exportCsvDetail'),
              onPress: () => void exportAs('csv'),
            },
            {
              key: 'import',
              label: translate('data.import'),
              detail: translate('data.importDetail'),
              onPress: () => void importFile(),
            },
          ]}
        />
      </Group>
      {status ? (
        <View style={styles.status}>
          {status.working ? <Working size="small" /> : null}
          <Text
            variant="caption"
            tone={status.error ? 'danger' : 'graphite'}
            style={styles.statusText}
            accessibilityLiveRegion="polite"
          >
            {status.text}
          </Text>
        </View>
      ) : null}

      <Group title={translate('about.title')}>
        <OptionList
          role="button"
          options={[
            {
              key: 'about',
              label: 'Giro',
              detail: version ? translate('about.version', { version }) : undefined,
              leading: <Mark size={22} />,
              onPress: () => router.push('/about'),
            },
            {
              key: 'privacy',
              label: translate('about.privacy'),
              onPress: () => router.push('/privacy'),
            },
            {
              key: 'terms',
              label: translate('about.terms'),
              onPress: () => router.push('/terms'),
            },
          ]}
        />
      </Group>
    </Screen>
  );
}

/** The settings about one thing, under its name. */
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View>
      <Text variant="title" accessibilityRole="header" style={styles.group}>
        {title}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  group: { marginTop: theme.space.sm, marginBottom: theme.space.lg },
  shortcuts: { marginTop: -theme.space.sm, marginBottom: theme.space.xxl },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.sm,
    marginTop: -theme.space.xl,
    marginBottom: theme.space.xxl,
  },
  statusText: { flexShrink: 1 },
  // StoreLinks sits under a list on its own; here it comes before one.
  webHint: { marginTop: theme.space.xl, marginBottom: theme.space.lg - theme.space.xxl },
}));
