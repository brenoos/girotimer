import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import {
  contactAddress,
  LEGAL,
  PRIVACY_SECTIONS,
  privacyDate,
  textParagraphs,
} from '@/core/legal/legal';
import { PARTNER_STORE } from '@/core/partner';
import { Button } from '@/ui/components/Button';
import { useOverlayLeave } from '@/ui/components/overlayLeave';
import { Screen } from '@/ui/components/Screen';
import { Text } from '@/ui/components/Text';
import { useDocumentTitle } from '@/ui/documentTitle';

/**
 * The privacy policy. The same texts make its public pages
 * (scripts/make-privacy.mjs), the address the stores ask for.
 */
export default function PrivacyScreen() {
  const { t: translate, i18n } = useTranslation();
  useDocumentTitle(translate('privacy.title'));
  const leave = useOverlayLeave();
  const close = () => leave(() => (router.canGoBack() ? router.back() : router.replace('/about')));
  const values = {
    owner: LEGAL.owner,
    cnpj: LEGAL.cnpj,
    email: contactAddress(i18n.language) ?? '—',
    store: PARTNER_STORE.name,
  };

  return (
    <Screen
      title={translate('privacy.title')}
      action={<Button label={translate('common.done')} onPress={close} />}
      sheet
    >
      <Text variant="caption" tone="graphite" style={styles.updated}>
        {translate('privacy.updated', { date: privacyDate(i18n.language) })}
      </Text>
      <Text variant="body" style={styles.intro}>
        {translate('privacy.intro')}
      </Text>
      {PRIVACY_SECTIONS.map((section) => (
        <View key={section} style={styles.section}>
          <Text variant="title" accessibilityRole="header">
            {translate(`privacy.sections.${section}.title`)}
          </Text>
          {textParagraphs(translate(`privacy.sections.${section}.body`, values)).map(
            (paragraph, index) => (
              <Text key={index} variant="body" tone="graphite" selectable>
                {paragraph}
              </Text>
            ),
          )}
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create((theme) => ({
  updated: { marginTop: -theme.space.md, marginBottom: theme.space.lg },
  intro: { marginBottom: theme.space.xxl },
  section: { gap: theme.space.sm, marginBottom: theme.space.xl },
}));
