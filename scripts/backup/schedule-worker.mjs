// The Cloudflare Worker that starts the daily backup on time. GitHub's own
// schedule runs hours late, or not at all, when GitHub is busy; Cloudflare's
// runs on the minute. Each day at 07:17 UTC it asks GitHub to run "Database
// backup" for production, as Actions → Run workflow does by hand.
//
// One file, no build and no imports, so it can be pasted into the dashboard or
// sent as it is (docs/SUPABASE.md, "Backup"). Its only secret, GITHUB_TOKEN, is
// a fine-grained token limited to this repository with Actions: read and
// write. It lives in the Worker's settings, never here.
//
// A failure makes the run fail in the Worker's logs. The workflow's own
// schedule, later in the day, is the fallback: it backs up only if no copy of
// production was made in the hours before, and then says so in its summary.

/** The repository and the workflow to run, on main, for production. */
export const DISPATCH = {
  url: 'https://api.github.com/repos/brenoos/giro/actions/workflows/backup.yml/dispatches',
  body: { ref: 'main', inputs: { source: 'prod' } },
};

/** GitHub answers a dispatch with no content. Anything else is a failure. */
const ACCEPTED = 204;
const ATTEMPTS = 3;

/**
 * Asks GitHub to run the backup, trying again when GitHub fails or can't be
 * reached. A refusal (a token that expired or can't run workflows) is not
 * tried again: it won't change by itself.
 * @param {{ GITHUB_TOKEN?: string }} environment
 * @param {{ fetch?: typeof fetch, wait?: (ms: number) => Promise<void> }} [tools]
 */
export async function dispatchBackup(environment, tools = {}) {
  const send = tools.fetch ?? fetch;
  const wait = tools.wait ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  if (!environment.GITHUB_TOKEN) {
    throw new Error('GITHUB_TOKEN is not set in the Worker: no backup was started.');
  }
  let failure = '';
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    if (attempt > 1) await wait(attempt * 10_000);
    let response;
    try {
      response = await send(DISPATCH.url, {
        method: 'POST',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${environment.GITHUB_TOKEN}`,
          'Content-Type': 'application/json',
          'User-Agent': 'giro-backup-schedule',
          'X-GitHub-Api-Version': '2022-11-28',
        },
        body: JSON.stringify(DISPATCH.body),
      });
    } catch {
      failure = 'GitHub could not be reached';
      continue;
    }
    if (response.status === ACCEPTED) return;
    // GitHub's message says what is wrong and never repeats the token.
    const message = (await response.text().catch(() => '')).slice(0, 300);
    failure = `GitHub answered ${response.status}: ${message}`;
    if (response.status < 500 && response.status !== 429) break;
  }
  throw new Error(`No backup was started. ${failure}`);
}

export default {
  /** Cloudflare's cron trigger. */
  async scheduled(_controller, environment) {
    await dispatchBackup(environment);
  },
};
