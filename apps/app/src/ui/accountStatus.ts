import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useAccount } from '@/state/account';

/** How the sync is going, in a sentence. Counts the minutes while it's on screen. */
export function useAccountStatus(): string {
  const { t: translate, i18n } = useTranslation();
  const { expired, choice, syncing, problem, pending, lastSyncedAt } = useAccount();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);

  if (expired) return translate('account.signInAgain');
  if (choice) return translate('account.choosePending');
  if (syncing && lastSyncedAt === null) return translate('account.syncing');
  if (problem === 'offline') {
    return pending > 0
      ? translate('account.offlinePending', { count: pending })
      : translate('account.offline');
  }
  // The server asked to wait: the rest goes by itself, a little at each sync.
  if (problem === 'tooMany' && pending > 0) {
    return translate('account.sendingPending', { count: pending });
  }
  if (problem) return translate(`account.errors.${problem}`);
  if (lastSyncedAt === null) return translate('account.connected');

  const minutes = Math.floor((now - lastSyncedAt) / 60_000);
  if (minutes < 1) return translate('account.syncedNow');
  if (minutes < 60) return translate('account.syncedMinutes', { count: minutes });
  const time = new Date(lastSyncedAt).toLocaleTimeString(i18n.language, {
    hour: '2-digit',
    minute: '2-digit',
  });
  return translate('account.syncedAt', { time });
}
