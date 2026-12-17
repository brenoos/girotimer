import { router } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, View, type TextInput } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import type { AccountContents } from '@/core/sync/types';
import { useRepository } from '@/db/DatabaseProvider';
import { useAccount, type PendingChoice } from '@/state/account';
import { reasonOf, type Reason } from '@/sync/server';
import { sessionStorage } from '@/sync/sessionStorage';
import { useAccountStatus } from '@/ui/accountStatus';
import { Button } from '@/ui/components/Button';
import { Checkbox } from '@/ui/components/Checkbox';
import { CodeField } from '@/ui/components/CodeField';
import { Mark } from '@/ui/components/Mark';
import { OptionList } from '@/ui/components/OptionList';
import { useOverlayEntered, useOverlayLeave } from '@/ui/components/overlayLeave';
import { Screen } from '@/ui/components/Screen';
import { Sheet } from '@/ui/components/Sheet';
import { Text } from '@/ui/components/Text';
import { TextField } from '@/ui/components/TextField';
import { Warning } from '@/ui/components/Warning';
import { confirm } from '@/ui/confirm';
import { useDocumentTitle } from '@/ui/documentTitle';
import { exportData, saveBackup } from '@/ui/exportData';

/** The server sends one code a minute to each email. */
const SECONDS_BETWEEN_CODES = 60;
const CODE_LENGTH = 6;

/** Sign in with a code by email, see how the sync goes, sign out. Never required. */
export default function AccountScreen() {
  const { t: translate } = useTranslation();
  useDocumentTitle(translate('account.title'));
  const leave = useOverlayLeave();
  const { available, account, expired, choice } = useAccount();

  const close = () =>
    leave(() => (router.canGoBack() ? router.back() : router.replace('/settings')));

  // A build without accounts, reached by its address: nothing to show here.
  useEffect(() => {
    if (!available) router.replace('/settings');
  }, [available]);
  if (!available) return null;

  return (
    <Screen
      // Signing in and choosing have their own headings, under the mark.
      title={account && !expired && !choice ? translate('account.title') : undefined}
      action={<Button label={translate('common.done')} onPress={close} />}
      sheet
    >
      {!account || expired ? (
        <SignIn expiredEmail={expired ? (account?.email ?? null) : null} />
      ) : choice ? (
        <Choice choice={choice} />
      ) : (
        <SignedIn email={account.email} />
      )}
    </Screen>
  );
}

/** The mark and what this step is about. */
function Heading({ children }: { children: string }) {
  return (
    <View style={styles.heading}>
      <Mark size={56} />
      <Text variant="display" accessibilityRole="header">
        {children}
      </Text>
    </View>
  );
}

function ErrorLine({ reason }: { reason: Reason | null }) {
  const { t: translate } = useTranslation();
  if (!reason) return null;
  return (
    <Text variant="body" tone="danger" style={styles.error} accessibilityLiveRegion="polite">
      {translate(`account.errors.${reason}`)}
    </Text>
  );
}

/** Email, then the code that was sent to it. */
function SignIn({ expiredEmail }: { expiredEmail: string | null }) {
  const { t: translate, i18n } = useTranslation();
  const { sendCode, enterCode } = useAccount();
  const [email, setEmail] = useState(expiredEmail ?? '');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [code, setCode] = useState('');
  const [stay, setStay] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState<Reason | null>(null);
  const [waitSeconds, setWaitSeconds] = useState(0);

  // Web: focus only once the panel is in place (see AGENTS.md, overlays).
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const entered = useOverlayEntered();
  const native = Platform.OS !== 'web';
  useEffect(() => {
    if (entered && !native) field.current?.focus();
  }, [entered, native, step]);

  useEffect(() => {
    if (waitSeconds <= 0) return;
    const timer = setTimeout(() => setWaitSeconds(waitSeconds - 1), 1_000);
    return () => clearTimeout(timer);
  }, [waitSeconds]);

  const address = email.trim().toLowerCase();

  const send = async () => {
    if (busy) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      setReason('invalidEmail');
      return;
    }
    setBusy(true);
    setReason(null);
    try {
      await sendCode(address, i18n.language);
      setCode('');
      setStep('code');
      setWaitSeconds(SECONDS_BETWEEN_CODES);
    } catch (error) {
      setReason(reasonOf(error));
    } finally {
      setBusy(false);
    }
  };

  const enter = async (typed: string) => {
    if (busy || typed.length < CODE_LENGTH) return;
    setBusy(true);
    setReason(null);
    try {
      await enterCode(address, typed, stay);
    } catch (error) {
      setReason(reasonOf(error));
      if (reasonOf(error) === 'wrongCode') setCode('');
    } finally {
      setBusy(false);
    }
  };

  if (step === 'email') {
    return (
      <>
        <Heading>{translate('account.signIn')}</Heading>
        <Text variant="body" tone="graphite" style={styles.intro}>
          {translate(expiredEmail ? 'account.introExpired' : 'account.intro')}
        </Text>
        <TextField
          key="email"
          ref={field}
          label={translate('account.email')}
          value={email}
          onChangeText={(text) => {
            setEmail(text);
            setReason(null);
          }}
          placeholder={translate('account.emailPlaceholder')}
          keyboardType="email-address"
          inputMode="email"
          autoComplete="email"
          textContentType="emailAddress"
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus={native}
          returnKeyType="send"
          onSubmitEditing={() => void send()}
        />
        {sessionStorage.asksToStay ? (
          <Checkbox
            label={translate('account.stay')}
            detail={translate('account.stayDetail')}
            checked={stay}
            onChange={setStay}
          />
        ) : null}
        <ErrorLine reason={reason} />
        <View style={styles.leading}>
          <Button
            label={translate(busy ? 'account.sending' : 'account.sendCode')}
            kind="primary"
            onPress={() => void send()}
          />
        </View>
        <Text variant="caption" tone="graphite" style={styles.privacy}>
          {translate('privacy.signIn')}{' '}
          <Text
            variant="caption"
            accessibilityRole="link"
            onPress={() => router.push('/privacy')}
            style={styles.privacyLink}
          >
            {translate('privacy.link')}
          </Text>
        </Text>
        <Text variant="caption" tone="graphite" style={styles.note}>
          {translate('account.optional')}
        </Text>
      </>
    );
  }

  return (
    <>
      <Heading>{translate('account.enterCode')}</Heading>
      <Text variant="body" tone="graphite" style={styles.intro}>
        {translate('account.codeSent', { email: address })}
      </Text>
      <CodeField
        key="code"
        ref={field}
        label={translate('account.code')}
        value={code}
        onChange={(typed) => {
          setCode(typed);
          if (typed) setReason(null);
          if (typed.length === CODE_LENGTH && typed !== code) void enter(typed);
        }}
        autoFocus={native}
        invalid={reason === 'wrongCode'}
      />
      <ErrorLine reason={reason} />
      <View style={styles.leading}>
        <Button
          label={translate(busy ? 'account.entering' : 'account.enter')}
          kind="primary"
          onPress={() => void enter(code)}
        />
      </View>
      <View style={styles.links}>
        {waitSeconds > 0 ? (
          <Text variant="body" tone="graphite" tabular style={styles.waiting}>
            {translate('account.sendAnotherIn', { seconds: waitSeconds })}
          </Text>
        ) : (
          <Button label={translate('account.sendAnother')} onPress={() => void send()} />
        )}
        <Button
          label={translate('account.anotherEmail')}
          onPress={() => {
            setStep('email');
            setReason(null);
          }}
        />
      </View>
    </>
  );
}

/** The two choices that delete something, which take a warning and a confirmation. */
type Replacing = 'local' | 'account';

type Amounts = Pick<AccountContents, 'sessions' | 'solves' | 'drills'>;
/** The texts that say how much is deleted. */
type Deleting =
  'accountOnlyWarning' | 'deviceOnlyWarning' | 'discardMessage' | 'replaceAccountMessage';

/** Both sides have data. Nothing moves until one of the choices is made. */
function Choice({ choice }: { choice: PendingChoice }) {
  const { t: translate } = useTranslation();
  const repository = useRepository();
  const account = useAccount();
  const { syncing, problem } = account;
  const [confirming, setConfirming] = useState(false);
  /** Kept while the sheet closes, so its text doesn't change on the way out. */
  const [replacing, setReplacing] = useState<Replacing>('local');
  const [exported, setExported] = useState<string | null>(null);
  const [working, setWorking] = useState<'merge' | Replacing | null>(null);

  const run = async (kind: 'merge' | Replacing, work: () => Promise<void>) => {
    if (working) return;
    setWorking(kind);
    setConfirming(false);
    await work().finally(() => setWorking(null));
  };

  const ask = (kind: Replacing) => {
    setReplacing(kind);
    setExported(null);
    setConfirming(true);
  };

  const exportBackup = async () => {
    setExported(translate('account.exporting'));
    try {
      const count =
        replacing === 'local'
          ? await exportData(repository, 'json')
          : await saveBackup(await account.backUpAccount());
      setExported(translate('data.exported', { count }));
    } catch {
      setExported(translate('data.exportFailed'));
    }
  };

  const leave = async () => {
    const sure = await confirm({
      title: translate('account.leaveChoiceTitle'),
      message: translate('account.leaveChoiceMessage'),
      confirmLabel: translate('account.signOut'),
      cancelLabel: translate('common.cancel'),
    });
    if (sure) await account.signOut(false);
  };

  const amounts = ({ solves, sessions, drills }: Amounts) => ({
    solves: translate('data.solveCount', { count: solves }),
    sessions: translate('data.sessionCount', { count: sessions }),
    drills: translate('data.drillCount', { count: drills }),
  });

  /** A text that says what is deleted: the training only when there is any. */
  const deleting = (text: Deleting, contents: Amounts) =>
    translate(
      contents.drills > 0 ? (`account.${text}Drills` as const) : (`account.${text}` as const),
      amounts(contents),
    );

  const side = (title: string, contents: Amounts) => (
    <View style={styles.side}>
      <Text variant="caption" tone="graphite">
        {title}
      </Text>
      <Text variant="title" tabular>
        {amounts(contents).solves}
      </Text>
      <Text variant="caption" tone="graphite" tabular>
        {amounts(contents).sessions}
      </Text>
      {contents.drills > 0 ? (
        <Text variant="caption" tone="graphite" tabular>
          {amounts(contents).drills}
        </Text>
      ) : null}
    </View>
  );

  const introduction =
    choice.changed === 'here'
      ? 'account.chooseChanged'
      : choice.changed === 'account'
        ? 'account.chooseChangedAccount'
        : choice.fromAnotherAccount
          ? 'account.chooseIntroOther'
          : 'account.chooseIntro';
  const accountHasData =
    choice.account.sessions > 0 || choice.account.solves > 0 || choice.account.drills > 0;

  return (
    <>
      <Heading>{translate('account.chooseTitle')}</Heading>
      <Text variant="body" tone="graphite" style={styles.intro}>
        {translate(introduction)}
      </Text>
      <View style={styles.sides}>
        {side(translate('account.here'), choice.local)}
        <View style={styles.divider} />
        {side(translate('account.inAccount'), choice.account)}
      </View>
      <ErrorLine reason={working || syncing ? null : problem} />
      {working ? (
        <Text variant="body" tone="graphite" accessibilityLiveRegion="polite">
          {translate(working === 'account' ? 'account.replacing' : 'account.downloading')}
        </Text>
      ) : (
        <>
          <OptionList
            role="button"
            options={[
              {
                key: 'merge',
                label: translate('account.merge'),
                detail: translate('account.mergeDetail'),
                onPress: () => void run('merge', account.merge),
              },
              {
                key: 'accountOnly',
                label: translate('account.accountOnly'),
                warning: deleting('accountOnlyWarning', choice.local),
                onPress: () => ask('local'),
              },
              // With nothing in the account, this would be the same as combining.
              ...(accountHasData
                ? [
                    {
                      key: 'deviceOnly',
                      label: translate('account.deviceOnly'),
                      warning: deleting('deviceOnlyWarning', choice.account),
                      onPress: () => ask('account'),
                    },
                  ]
                : []),
            ]}
          />
          {/* Apart from the choices: it isn't one of them. */}
          <View style={styles.links}>
            <Button label={translate('account.leaveChoice')} onPress={() => void leave()} />
          </View>
        </>
      )}
      <Sheet
        visible={confirming}
        title={translate(
          replacing === 'local' ? 'account.discardTitle' : 'account.replaceAccountTitle',
        )}
        onClose={() => setConfirming(false)}
      >
        <View style={styles.intro}>
          <Warning>
            {replacing === 'local'
              ? deleting('discardMessage', choice.local)
              : deleting('replaceAccountMessage', choice.account)}
          </Warning>
        </View>
        <OptionList
          role="button"
          options={[
            {
              key: 'export',
              label: translate(
                replacing === 'local' ? 'account.exportFirst' : 'account.exportAccountFirst',
              ),
              detail:
                exported ??
                translate(
                  replacing === 'local' ? 'data.exportBackupDetail' : 'account.exportAccountDetail',
                ),
              onPress: () => void exportBackup(),
            },
            {
              key: 'cancel',
              label: translate('common.cancel'),
              onPress: () => setConfirming(false),
            },
            {
              key: 'replace',
              label: translate(
                replacing === 'local' ? 'account.discard' : 'account.replaceAccount',
              ),
              destructive: true,
              onPress: () =>
                void run(
                  replacing,
                  replacing === 'local' ? account.replaceLocal : account.replaceAccount,
                ),
            },
          ]}
        />
      </Sheet>
    </>
  );
}

function SignedIn({ email }: { email: string }) {
  const { t: translate } = useTranslation();
  const status = useAccountStatus();
  const { sync, signOut, deleteAccount, canRemove } = useAccount();
  const [leaving, setLeaving] = useState(false);
  const [removable, setRemovable] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const leaveAccount = async (remove: boolean) => {
    if (remove) {
      const sure = await confirm({
        title: translate('account.removeTitle'),
        message: translate('account.removeTimesWarning'),
        confirmLabel: translate('account.removeTimes'),
        cancelLabel: translate('common.cancel'),
        destructive: true,
      });
      if (!sure) return;
    }
    setLeaving(false);
    setMessage(null);
    const done = await signOut(remove);
    if (!done) setMessage(translate('account.notAllSent'));
  };

  const remove = async () => {
    const sure = await confirm({
      title: translate('account.deleteTitle'),
      message: translate('account.deleteMessage', { email }),
      confirmLabel: translate('account.delete'),
      cancelLabel: translate('common.cancel'),
      destructive: true,
    });
    if (!sure) return;
    setMessage(null);
    try {
      await deleteAccount();
    } catch (error) {
      setMessage(translate(`account.errors.${reasonOf(error)}`));
    }
  };

  return (
    <>
      <Text variant="bodyStrong" selectable>
        {email}
      </Text>
      <Text variant="body" tone="graphite" style={styles.intro} accessibilityLiveRegion="polite">
        {status}
      </Text>
      {message ? (
        <Text variant="body" tone="danger" style={styles.error} accessibilityLiveRegion="polite">
          {message}
        </Text>
      ) : null}
      <OptionList
        role="button"
        options={[
          {
            key: 'sync',
            label: translate('account.syncNow'),
            onPress: () => {
              setMessage(null);
              void sync();
            },
          },
          {
            key: 'signOut',
            label: translate('account.signOut'),
            onPress: () => {
              setRemovable(canRemove());
              setLeaving(true);
            },
          },
          {
            key: 'delete',
            label: translate('account.delete'),
            destructive: true,
            warning: translate('account.deleteDetail'),
            onPress: () => void remove(),
          },
        ]}
      />
      <Sheet
        visible={leaving}
        title={translate('account.signOutTitle')}
        onClose={() => setLeaving(false)}
      >
        <OptionList
          role="button"
          options={[
            {
              key: 'keep',
              label: translate('account.keepTimes'),
              detail: translate('account.keepTimesDetail'),
              onPress: () => void leaveAccount(false),
            },
            // Only when the account has them all; otherwise they'd be lost.
            ...(removable
              ? [
                  {
                    key: 'remove',
                    label: translate('account.removeTimes'),
                    warning: translate('account.removeTimesWarning'),
                    onPress: () => void leaveAccount(true),
                  },
                ]
              : []),
            {
              key: 'cancel',
              label: translate('common.cancel'),
              onPress: () => setLeaving(false),
            },
          ]}
        />
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  heading: { gap: theme.space.xl, marginBottom: theme.space.sm },
  intro: { marginBottom: theme.space.xl },
  error: { marginBottom: theme.space.lg },
  leading: { alignItems: 'flex-start' },
  note: { marginTop: theme.space.xl },
  privacy: { marginTop: theme.space.md },
  privacyLink: {
    fontFamily: theme.fonts.semibold,
    textDecorationLine: 'underline',
    _web: { cursor: 'pointer' },
  },
  links: { alignItems: 'flex-start', marginTop: theme.space.lg, marginLeft: -theme.space.sm },
  waiting: { paddingHorizontal: theme.space.sm, paddingVertical: theme.space.md },
  sides: {
    flexDirection: 'row',
    marginBottom: theme.space.xl,
    paddingVertical: theme.space.lg,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: theme.colors.rule,
  },
  side: { flex: 1, gap: theme.space.xs },
  divider: {
    width: 1,
    marginHorizontal: theme.space.lg,
    backgroundColor: theme.colors.rule,
  },
}));
