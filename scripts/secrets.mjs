// What counts as a key or password, shared by the checks. Nothing here prints
// or returns the value found, only what kind it is and where.

/** Kinds of secret that can be told by their shape. */
const KINDS = [
  ['Supabase secret key', /sb_secret_[A-Za-z0-9_-]{8,}/],
  ['Supabase access token', /\bsbp_[A-Za-z0-9_]{20,}/],
  ['webhook secret', /\bwhsec_[A-Za-z0-9+/=]{16,}/],
  ['signed token (JWT)', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}/],
  [
    'database address with password',
    /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^\s:@/'"`<>]+:[^\s@/'"`<>]+@/i,
  ],
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['Anthropic key', /\bsk-ant-[A-Za-z0-9_-]{16,}/],
  ['OpenAI key', /\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}/],
  ['Stripe key', /\b[rs]k_(?:live|test)_[A-Za-z0-9]{16,}/],
  ['Resend key', /\bre_[A-Za-z0-9]{6,}_[A-Za-z0-9]{16,}/],
  ['AWS key', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['Google key', /\bAIza[0-9A-Za-z_-]{35}/],
  ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/],
  ['npm token', /\bnpm_[A-Za-z0-9]{36}\b/],
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  [
    'value of a secret variable',
    /\b(?:[A-Z][A-Z0-9_]*_)?(?:SECRET|SERVICE_ROLE|PASSWORD|PRIVATE)(?:_KEY|_TOKEN)?[ \t]*=[ \t]*["']?[A-Za-z0-9+/_=-]{12,}/,
  ],
];

/** Public, so fine in a published app, but still kept out of git. */
const PUBLIC_KINDS = [['Supabase public key', /sb_publishable_[A-Za-z0-9_-]{8,}/]];

/**
 * The kinds of secret in a text, with the line of each.
 * @param {string} text
 * @param {{ allowPublic?: boolean }} [options]
 * @returns {{ kind: string, line: number }[]}
 */
export function findSecrets(text, { allowPublic = false } = {}) {
  const kinds = allowPublic ? KINDS : [...KINDS, ...PUBLIC_KINDS];
  return kinds.flatMap(([kind, pattern]) => {
    const matches = text.matchAll(new RegExp(pattern.source, `${pattern.flags}g`));
    return [...matches].map((match) => ({
      kind,
      line: text.slice(0, match.index).split('\n').length,
    }));
  });
}

/**
 * Why a file can't be in git whatever it contains, or null.
 * @param {string} path
 */
export function forbiddenFile(path) {
  const name = path.split('/').at(-1) ?? '';
  if (name === '.env.example') return null;
  if (/^\.env($|\.)/.test(name)) return 'environment file';
  if (name.startsWith('.dev.vars')) return 'environment file';
  if (/^supabase\/\.(temp|branches)\//.test(path)) return 'Supabase link file';
  if (/\.(pem|p8|p12|jks|keystore|mobileprovision)$/i.test(name)) return 'signing file';
  if (/^(google-services\.json|GoogleService-Info\.plist|credentials\.json)$/.test(name)) {
    return 'credentials file';
  }
  return null;
}

/**
 * Names that have a value in an example file, which must have none.
 * @param {string} text
 * @returns {string[]}
 */
export function filledNames(text) {
  return text
    .split('\n')
    .map((line) => /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line))
    .filter((match) => match !== null && match[2]?.trim() !== '')
    .map((match) => /** @type {RegExpExecArray} */ (match)[1] ?? '');
}

/**
 * Why a variable can't go in the app, or null. Anything named EXPO_PUBLIC_ is
 * copied into the app, where anyone can read it.
 * @param {string} name
 * @param {string} value
 */
export function unsafePublicVariable(name, value) {
  if (!name.startsWith('EXPO_PUBLIC_') || value.trim() === '') return null;
  if (/SECRET|SERVICE|PASSWORD|PRIVATE|DATABASE_URL/i.test(name)) return 'its name says secret';
  const [found] = findSecrets(value, { allowPublic: true });
  if (found) return found.kind;
  if (name === 'EXPO_PUBLIC_SUPABASE_KEY' && !/^sb_publishable_[A-Za-z0-9_-]+$/.test(value)) {
    return 'not a public key (sb_publishable_…)';
  }
  if (name === 'EXPO_PUBLIC_SUPABASE_URL') {
    if (
      !/^https:\/\/[a-z0-9.-]+\/?$/.test(value) &&
      !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(value)
    ) {
      return 'not a plain https address';
    }
  }
  return null;
}
