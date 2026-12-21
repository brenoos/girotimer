import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Linking, Platform, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { LOCKUP } from '@/core/brand/lockup';
import { contactAddress, copyrightYears, LEGAL, SOURCE_FILE } from '@/core/legal/legal';
import { appVersion } from '@/ui/appVersion';
import { Button } from '@/ui/components/Button';
import { Mark } from '@/ui/components/Mark';
import { OptionList, type Option } from '@/ui/components/OptionList';
import { useOverlayLeave } from '@/ui/components/overlayLeave';
import { Screen } from '@/ui/components/Screen';
import { Text } from '@/ui/components/Text';
import { useDocumentTitle } from '@/ui/documentTitle';
import { reviewUrl } from '@/ui/review';
import { updateStamp } from '@/ui/updateStamp';

/**
 * What Giro is, which version, under which license (the "Appropriate Legal
 * Notices" of GPLv3 §5(d)), and where its privacy policy, its terms of use and
 * its maker are.
 */
export default function AboutScreen() {
  const { t: translate, i18n } = useTranslation();
  useDocumentTitle(translate('about.title'));
  const leave = useOverlayLeave();
  const close = () =>
    leave(() => (router.canGoBack() ? router.back() : router.replace('/settings')));

  const { version, build } = appVersion();
  const updated = updateStamp();
  const options: Option[] = [
    {
      key: 'licenses',
      label: translate('about.licenses'),
      detail: translate('about.licensesDetail'),
      onPress: () => router.push('/licenses'),
    },
    {
      key: 'privacy',
      label: translate('about.privacy'),
      detail: translate('about.privacyDetail'),
      onPress: () => router.push('/privacy'),
    },
    {
      key: 'terms',
      label: translate('about.terms'),
      detail: translate('about.termsDetail'),
      onPress: () => router.push('/terms'),
    },
  ];
  const contactEmail = contactAddress(i18n.language);
  const review = reviewUrl();
  if (review)
    options.push({
      key: 'rate',
      label: translate('about.rate'),
      detail: translate(Platform.OS === 'ios' ? 'about.rateAppStore' : 'about.rateGooglePlay'),
      onPress: () =>
        void Linking.openURL(review).catch((error: unknown) =>
          console.warn('Store not opened', error),
        ),
    });
  options.push({
    key: 'source',
    label: translate('about.sourceCode'),
    detail: translate('about.sourceCodeRepository'),
    onPress: () => void Linking.openURL(LEGAL.sourceRepository),
  });
  // The site may serve a version newer than the last one in the stores, so
  // the web also offers its own source, written next to it by `build:web`.
  if (Platform.OS === 'web')
    options.push({
      key: 'sourceZip',
      label: translate('about.sourceZip'),
      detail: translate('about.sourceCodeDetail'),
      onPress: () => void Linking.openURL(`/${SOURCE_FILE}`),
    });
  if (contactEmail)
    options.push({
      key: 'contact',
      label: translate('about.contact'),
      detail: contactEmail,
      onPress: () => void Linking.openURL(`mailto:${contactEmail}`),
    });

  return (
    <Screen
      title={translate('about.title')}
      action={<Button label={translate('common.done')} onPress={close} />}
      sheet
    >
      <View style={styles.identity}>
        <View style={styles.lockup}>
          <Mark size={LOCKUP.mark} />
          <Text variant="title">Giro</Text>
        </View>
        <Text variant="body" tone="graphite">
          {translate('about.tagline')}
        </Text>
        {version ? (
          <Text variant="caption" tone="graphite" tabular selectable>
            {build
              ? translate('about.versionBuild', { version, build })
              : translate('about.version', { version })}
          </Text>
        ) : null}
        {updated ? (
          <Text variant="caption" tone="graphite" tabular selectable>
            {translate('about.updated', {
              date: updated.toLocaleString(i18n.language, {
                dateStyle: 'medium',
                timeStyle: 'short',
              }),
            })}
          </Text>
        ) : null}
      </View>

      <View style={styles.notice}>
        <Text variant="title" accessibilityRole="header">
          {translate('about.licenseTitle')}
        </Text>
        <Text variant="bodyStrong">
          {translate('about.copyright', {
            years: copyrightYears(new Date()),
            owner: LEGAL.owner,
          })}
        </Text>
        <Text variant="body" tone="graphite">
          {translate('about.license')}
        </Text>
        <Text variant="body" tone="graphite">
          {translate('about.warranty')}
        </Text>
      </View>

      <OptionList role="button" options={options} />
    </Screen>
  );
}

const styles = StyleSheet.create((theme) => ({
  identity: { gap: theme.space.xs, marginBottom: theme.space.xxl },
  lockup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: LOCKUP.gap,
    marginBottom: theme.space.sm,
  },
  notice: { gap: theme.space.md, marginBottom: theme.space.xl },
}));
