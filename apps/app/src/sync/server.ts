import {
  AuthClient,
  isAuthApiError,
  isAuthRetryableFetchError,
  type AuthError,
} from '@supabase/auth-js';

import type { SyncConfiguration } from '@/core/sync/configuration';
import { createSyncServer, MissingFunctionError } from '@/core/sync/requests';

import { sessionStorage } from './sessionStorage';
import type { RememberedAccount } from './sessionStorageTypes';

/** Longer than this, a request counts as no connection. */
const TIMEOUT_MS = 20_000;

/** Why a request failed, as a translation key under `account.errors`. */
export type Reason =
  'offline' | 'signedOut' | 'invalidEmail' | 'wrongCode' | 'tooMany' | 'accountFull' | 'failed';

/** Carries a reason the app can put in its own words, never the server's text. */
export class AccountError extends Error {
  constructor(public readonly reason: Reason) {
    super(reason);
    this.name = 'AccountError';
  }
}

export const reasonOf = (error: unknown): Reason =>
  error instanceof AccountError ? error.reason : 'failed';

/** Signals by itself, because not every engine has `AbortSignal.timeout`. */
async function fetchInTime(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function fromAuth(error: AuthError): AccountError {
  if (isAuthRetryableFetchError(error)) return new AccountError('offline');
  if (error.status === 429) return new AccountError('tooMany');
  if (isAuthApiError(error)) {
    switch (error.code) {
      case 'otp_expired':
      case 'otp_disabled':
      case 'bad_code_verifier':
        return new AccountError('wrongCode');
      case 'email_address_invalid':
      case 'validation_failed':
        return new AccountError('invalidEmail');
      case 'over_email_send_rate_limit':
      case 'over_request_rate_limit':
        return new AccountError('tooMany');
    }
  }
  return new AccountError('failed');
}

/** The account's server: sign-in by code, and the functions of supabase/migrations. */
export function createServer({ url, key }: SyncConfiguration) {
  const auth = new AuthClient({
    url: `${url}/auth/v1`,
    headers: { apikey: key },
    fetch: fetchInTime,
    storage: sessionStorage,
    storageKey: 'giro-account',
    persistSession: true,
    // Renewed when needed, by `accessToken`.
    autoRefreshToken: false,
    detectSessionInUrl: false,
  });

  /** A valid token, renewed if it expired. Throws `signedOut` when there's no session anymore. */
  const accessToken = async (): Promise<string> => {
    const { data, error } = await auth.getSession();
    if (data.session) return data.session.access_token;
    if (error && isAuthRetryableFetchError(error)) throw new AccountError('offline');
    throw new AccountError('signedOut');
  };

  const call = async <Answer>(name: string, parameters: object = {}): Promise<Answer> => {
    const token = await accessToken();
    let response: Response;
    try {
      response = await fetchInTime(`${url}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers: {
          apikey: key,
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(parameters),
      });
    } catch {
      throw new AccountError('offline');
    }
    if (response.ok) {
      const text = await response.text().catch(() => {
        throw new AccountError('offline');
      });
      return (text ? JSON.parse(text) : null) as Answer;
    }
    // The address is fixed, so only the function, or one of its parameters, can be missing.
    if (response.status === 404) throw new MissingFunctionError(name);
    if (response.status === 401) throw new AccountError('signedOut');
    if (response.status === 429) throw new AccountError('tooMany');
    if (response.status >= 502 && response.status <= 504) throw new AccountError('offline');
    const body = (await response.json().catch(() => null)) as { message?: unknown } | null;
    throw new AccountError(body?.message === 'accountFull' ? 'accountFull' : 'failed');
  };

  return {
    ...createSyncServer(call, Date.now),

    /** Emails a code, in the app's language; a new email gets an account once confirmed. */
    sendCode: async (email: string, language: string) => {
      const { error } = await auth.signInWithOtp({
        email,
        options: {
          shouldCreateUser: true,
          data: { language },
          // Nothing opens it: it tells the email template this device's language.
          emailRedirectTo: `giro://email/${language}`,
        },
      });
      if (error) throw fromAuth(error);
    },

    /** Signs in with the emailed code. */
    enterCode: async (email: string, code: string): Promise<RememberedAccount> => {
      const { data, error } = await auth.verifyOtp({ email, token: code, type: 'email' });
      if (error) throw fromAuth(error);
      if (!data.user?.email) throw new AccountError('failed');
      const language: unknown = data.user.user_metadata?.language;
      return {
        id: data.user.id,
        email: data.user.email,
        ...(typeof language === 'string' ? { language } : {}),
      };
    },

    /** The language of the next emails. */
    setLanguage: async (language: string) => {
      await accessToken();
      const { error } = await auth.updateUser({ data: { language } });
      if (error) throw fromAuth(error);
    },

    /** Signs out of this device only. Works offline. */
    signOut: async () => {
      await auth.signOut({ scope: 'local' });
    },

    deleteAccount: (email: string) => call<null>('delete_account', { email }),
  };
}

export type AccountServer = ReturnType<typeof createServer>;
