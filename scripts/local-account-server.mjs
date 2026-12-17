// A stand-in for the account server, for development without a Supabase
// project: the real SQL of supabase/migrations on a Postgres in memory, and
// an imitation of the sign-in. Codes show up in this terminal. Everything is
// forgotten when it stops.
//
//   pnpm run account-server
//
// and in apps/app/.env.development.local (ignored by git):
//   EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
//   EXPO_PUBLIC_SUPABASE_KEY=sb_publishable_local
import { randomInt, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

import { asCaller, createDatabase, failureOf } from '../supabase/tests/database.ts';

const PORT = Number(process.env.PORT ?? 54321);
const KEY = 'sb_publishable_local';
const SECONDS_BETWEEN_CODES = Number(process.env.SECONDS_BETWEEN_CODES ?? 60);
const CODE_SECONDS = Number(process.env.CODE_SECONDS ?? 3600);
const TOKEN_SECONDS = Number(process.env.TOKEN_SECONDS ?? 3600);

const FUNCTIONS = {
  sync_pull: ['device_id', 'since', 'after', 'kinds'],
  sync_push: ['device_id', 'since', 'changes'],
  sync_summary: ['kinds'],
  delete_account: ['email'],
};

// WITHOUT_DRILLS=1 imitates a project where the migration of the drills wasn't applied.
const database = await createDatabase({ withDrills: process.env.WITHOUT_DRILLS !== '1' });
/** Codes waiting to be typed, by email. */
const codes = new Map();
/** Access token → account and when it ends. */
const accessTokens = new Map();
/** Refresh token → account and email. Each works once. */
const refreshTokens = new Map();

class Refused extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

function startSession(account, email) {
  const now = Math.floor(Date.now() / 1000);
  const session = {
    access_token: `access-${randomUUID()}`,
    refresh_token: `refresh-${randomUUID()}`,
    token_type: 'bearer',
    expires_in: TOKEN_SECONDS,
    expires_at: now + TOKEN_SECONDS,
    user: { id: account, email, aud: 'authenticated', role: 'authenticated' },
  };
  accessTokens.set(session.access_token, { account, until: session.expires_at });
  refreshTokens.set(session.refresh_token, { account, email });
  return session;
}

async function findUser(email) {
  const { rows } = await database.query('select id from auth.users where email = $1', [email]);
  return rows[0];
}

async function sendCode(body, redirect) {
  const email = String(body.email ?? '').toLowerCase();
  if (!/^[^@\s]+@[^@\s]+$/.test(email)) throw new Refused(400, 'validation_failed');
  const last = codes.get(email);
  if (last && Date.now() - last.at < SECONDS_BETWEEN_CODES * 1000) {
    throw new Refused(429, 'over_email_send_rate_limit');
  }
  const code = String(randomInt(1_000_000)).padStart(6, '0');
  codes.set(email, { code, at: Date.now() });
  if (!(await findUser(email))) {
    const values = [randomUUID(), email];
    await database.query('insert into auth.users (id, email) values ($1, $2)', values);
  }
  console.log(`Code for ${email}: ${code} (${redirect ?? 'no language'})`);
  return {};
}

async function enterCode(body) {
  const email = String(body.email ?? '').toLowerCase();
  const sent = codes.get(email);
  const user = await findUser(email);
  const late = sent && Date.now() - sent.at > CODE_SECONDS * 1000;
  if (!sent || !user || late || sent.code !== body.token) throw new Refused(403, 'otp_expired');
  codes.delete(email);
  await database.query(
    'update auth.users set email_confirmed_at = now(), last_sign_in_at = now() where id = $1',
    [user.id],
  );
  return startSession(user.id, email);
}

async function renewSession(body) {
  const known = refreshTokens.get(body.refresh_token);
  if (!known || !(await findUser(known.email))) throw new Refused(400, 'refresh_token_not_found');
  refreshTokens.delete(body.refresh_token);
  return startSession(known.account, known.email);
}

/** Only what the app changes: the language. */
async function changeUser(body, token) {
  const known = accessTokens.get(token);
  if (!known || known.until < Date.now() / 1000) throw new Refused(401, 'bad_jwt');
  console.log(`Language of an account: ${body.data?.language}`);
  const { rows } = await database.query('select email from auth.users where id = $1', [
    known.account,
  ]);
  const user = { id: known.account, email: rows[0]?.email, user_metadata: body.data };
  return { ...user, aud: 'authenticated', role: 'authenticated' };
}

async function callFunction(name, body, token) {
  // Like the real one: without one of its parameters, it doesn't have the function.
  const parameters = FUNCTIONS[name];
  if (!parameters || Object.keys(body).some((key) => !parameters.includes(key))) {
    throw new Refused(404, 'PGRST202');
  }
  const known = accessTokens.get(token);
  if (!known || known.until < Date.now() / 1000) throw new Refused(401, 'PGRST301');
  const names = parameters.filter((parameter) => parameter in body);
  const values = names.map((parameter) =>
    parameter === 'changes' ? JSON.stringify(body[parameter]) : body[parameter],
  );
  const given = names.map((parameter, index) => `${parameter} => $${index + 1}`).join(', ');
  try {
    const sql = `select public.${name}(${given}) as answer`;
    const [row] = await asCaller(database, known.account, sql, values);
    return row.answer;
  } catch (error) {
    const { status, code } = failureOf(error);
    throw new Refused(status, code);
  }
}

function answer(route, body, token, redirect) {
  switch (route) {
    case '/auth/v1/otp':
      return sendCode(body, redirect);
    case '/auth/v1/verify':
      return enterCode(body);
    case '/auth/v1/token':
      return renewSession(body);
    case '/auth/v1/user':
      return changeUser(body, token);
    case '/auth/v1/logout':
      accessTokens.delete(token);
      return {};
    default:
      return callFunction(route.replace('/rest/v1/rpc/', ''), body, token);
  }
}

async function handle(request, response) {
  const url = new URL(request.url ?? '/', 'http://localhost');
  response.setHeader('access-control-allow-origin', '*');
  response.setHeader('access-control-allow-headers', '*, authorization');
  response.setHeader('access-control-allow-methods', 'GET, POST, PUT');
  response.setHeader('cross-origin-resource-policy', 'cross-origin');
  if (request.method === 'OPTIONS') {
    response.writeHead(204).end();
    return;
  }
  const send = (status, body) => {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(body ?? null));
  };
  try {
    if (request.headers.apikey !== KEY) throw new Refused(401, 'no_api_key');
    let text = '';
    for await (const chunk of request) text += chunk;
    const token = (request.headers.authorization ?? '').replace('Bearer ', '');
    send(
      200,
      await answer(
        url.pathname,
        text ? JSON.parse(text) : {},
        token,
        url.searchParams.get('redirect_to'),
      ),
    );
  } catch (error) {
    if (!(error instanceof Refused)) console.error(error);
    const { status = 500, code = 'failed' } = error instanceof Refused ? error : {};
    send(status, { code, error_code: code, message: code });
  }
}

createServer(handle).listen(PORT, '127.0.0.1', () =>
  console.log(`Account server on http://127.0.0.1:${PORT}`),
);
