// A page whose code doesn't come starts anyway, a moment later
// (public/missing-code.js). On 17/12/2026 a deploy answered the new code's
// address with the page itself, kept for a year: a blank screen, and a service
// worker that had installed that page as the code kept it until every tab of
// Giro was closed.
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';

import {
  PAGE_HEADERS,
  ROOT_DIRECTORY,
  createPageClient,
  findChromeBinary,
  startHeadlessChrome,
  startStaticServer,
  stopChrome,
} from './web-browser.mjs';

const ATTEMPTS_KEY = 'giro.startAttempts';
const STARTED = `document.querySelectorAll('[role="tab"]').length === 4`;
const SAID = `document.querySelector('.giro-stalled') !== null`;
/** The first wait before a reload, as public/missing-code.js has it. */
const FIRST_WAIT_MS = Number(
  /WAITS_MS = \[(\d+)/.exec(
    readFileSync(path.join(ROOT_DIRECTORY, 'apps/app/public/missing-code.js'), 'utf8'),
  )?.[1],
);
/** Every wait of the page cut to `longest` ms: the attempts in a moment. */
const quickWaits = (/** @type {number} */ longest) => `(() => {
  const wait = window.setTimeout;
  window.setTimeout = (callback, ms, ...values) => wait(callback, Math.min(Number(ms) || 0, ${longest}), ...values);
})();`;

/** The app's own code, the last of the scripts the page names. @param {string} directory */
function entryOf(directory) {
  const page = readFileSync(path.join(directory, 'index.html'), 'utf8');
  const scripts = [...page.matchAll(/<script src="(\/_expo\/static\/js\/web\/[^"]+\.js)"/g)];
  const entry = scripts.at(-1)?.[1];
  if (!entry) throw new Error('The export names no code of the app.');
  return entry;
}

/**
 * The root layout's file: not named by the page, loaded once its code runs, and
 * the one that says the app started (`giro:started`).
 * @param {string} directory
 */
function rootLayoutOf(directory) {
  const page = readFileSync(path.join(directory, 'index.html'), 'utf8');
  const folder = path.join(directory, '_expo/static/js/web');
  const found = readdirSync(folder)
    .map((name) => `/_expo/static/js/web/${name}`)
    .filter((pathname) => pathname.endsWith('.js') && !page.includes(pathname))
    .filter((pathname) =>
      readFileSync(path.join(directory, pathname), 'utf8').includes('giro:started'),
    );
  if (found.length !== 1) throw new Error(`Expected one root layout file, found ${found.length}.`);
  return found[0];
}

/** The app's words in English, whatever the browser's language. */
const IN_ENGLISH = `localStorage.setItem('preferences', JSON.stringify({ language: 'en-US' }));`;

/**
 * The next version of an export, as a deploy brings: its code under a new name,
 * the page and the service worker naming it.
 * @param {string} directory @param {string} nextDirectory
 */
function nextVersion(directory, nextDirectory) {
  cpSync(directory, nextDirectory, { recursive: true });
  const entry = entryOf(directory);
  const nextEntry = entry.replace(/-[0-9a-f]+\.js$/, `-${'e'.repeat(32)}.js`);
  renameSync(path.join(nextDirectory, entry), path.join(nextDirectory, nextEntry));

  const pageFile = path.join(nextDirectory, 'index.html');
  const page = readFileSync(pageFile, 'utf8');
  const nextPage = page.replace(entry, nextEntry);
  writeFileSync(pageFile, nextPage);

  const workerFile = path.join(nextDirectory, 'sw.js');
  const revision = (/** @type {string} */ text) => createHash('md5').update(text).digest('hex');
  const worker = readFileSync(workerFile, 'utf8')
    .replace(entry.slice(1), nextEntry.slice(1))
    .replace(revision(page), revision(nextPage));
  writeFileSync(workerFile, worker);
  return nextEntry;
}

describe('a page whose code does not come', () => {
  /** @type {string} */
  let exportDirectory;
  /** @type {string} */
  let nextDirectory;
  /** @type {string} */
  let profileDirectory;
  /** @type {import('node:http').Server} */
  let server;
  /** @type {number} */
  let port;
  /** @type {import('node:child_process').ChildProcess} */
  let browserProcess;
  /** @type {Awaited<ReturnType<typeof createPageClient>>} */
  let pageClient;

  /** What the server answers from: one version, then the next. */
  const serving = {
    directory: '',
    /** @type {((pathname: string, response: import('node:http').ServerResponse) => boolean) | undefined} */
    answer: undefined,
  };
  /** @type {Map<string, number>} */
  const requests = new Map();
  const requestsOf = (/** @type {string} */ pathname) => requests.get(pathname) ?? 0;

  /**
   * A file of the code answers as Pages does during a deploy, for the first
   * `times` requests and while `failing` holds: a 404 (with the 404 pages), or
   * the page (without them), kept for a year as on 17/12/2026 (`kept`).
   */
  function failFile(
    /** @type {string} */ file,
    /** @type {number} */ times,
    /** @type {'missing' | 'page' | 'kept'} */ how,
    failing = () => true,
  ) {
    serving.answer = (pathname, response) => {
      if (pathname !== file || requestsOf(file) > times || !failing()) return false;
      if (how === 'missing') {
        response.writeHead(404, { ...PAGE_HEADERS, 'Cache-Control': 'no-store' });
        response.end();
      } else {
        response.writeHead(200, {
          ...PAGE_HEADERS,
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': how === 'kept' ? 'public, max-age=31536000, immutable' : 'no-store',
        });
        response.end(readFileSync(path.join(exportDirectory, 'index.html')));
      }
      return true;
    };
  }

  /** The app's own code fails, as `failFile` says. */
  function failEntry(/** @type {number} */ times, /** @type {'missing' | 'page' | 'kept'} */ how) {
    failFile(entryOf(exportDirectory), times, how);
  }

  /** Every address of the site answers an error. */
  function siteDown() {
    serving.answer = (pathname, response) => {
      response.writeHead(503, PAGE_HEADERS);
      response.end();
      return true;
    };
  }

  /** Presses the message's button, and waits for the page it loads. */
  async function pressTryAgain() {
    const loaded = pageClient.waitForEvent('Page.loadEventFired', 20_000);
    await pageClient.evaluate(`document.querySelector('.giro-stalled-action').click(), true`);
    await loaded;
  }

  /**
   * Runs `run` with no cache of the browser's, not even the one in memory that
   * would give a file an earlier test loaded without asking the server.
   */
  async function withoutCache(/** @type {() => Promise<void>} */ run) {
    await pageClient.send('Network.enable');
    await pageClient.send('Network.setCacheDisabled', { cacheDisabled: true });
    try {
      await run();
    } finally {
      await pageClient.send('Network.setCacheDisabled', { cacheDisabled: false });
      await pageClient.send('Network.disable');
    }
  }

  /** Runs `source` in every page opened while `run` goes on. */
  async function withScript(/** @type {string} */ source, /** @type {() => Promise<void>} */ run) {
    const added = await pageClient.send('Page.addScriptToEvaluateOnNewDocument', { source });
    try {
      await run();
    } finally {
      await pageClient.send('Page.removeScriptToEvaluateOnNewDocument', {
        identifier: added.identifier,
      });
    }
  }

  /** Opens the app where its service worker runs, and waits for the worker to serve it. */
  async function openWithWorker() {
    // *.localhost turns the service worker on (src/ui/appUpdate.web.ts).
    const address = `http://giro.localhost:${port}/`;
    await open(address);
    await pageClient.waitFor(STARTED, 20_000);
    await pageClient.waitFor('navigator.serviceWorker.controller !== null', 30_000);
    return address;
  }

  /** Puts `body` in the service worker's copy of `pathname`, as a page. */
  async function spoilCopy(/** @type {string} */ pathname, /** @type {string} */ body) {
    await pageClient.evaluate(`(async () => {
      const name = (await caches.keys()).find((key) => key.includes('precache'));
      const cache = await caches.open(name);
      const request = (await cache.keys()).find(
        (key) => new URL(key.url).pathname === ${JSON.stringify(pathname)},
      );
      await cache.put(
        request,
        new Response(${JSON.stringify(body)}, {
          headers: { 'Content-Type': 'text/html', 'X-Content-Type-Options': 'nosniff' },
        }),
      );
      return true;
    })()`);
  }

  /** What the service worker keeps for `pathname`: its type and its text. */
  function copyOf(/** @type {string} */ pathname) {
    return pageClient.evaluate(`(async () => {
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        for (const request of await cache.keys()) {
          if (new URL(request.url).pathname !== ${JSON.stringify(pathname)}) continue;
          const response = await cache.match(request);
          return { type: response.headers.get('Content-Type'), text: await response.text() };
        }
      }
      return null;
    })()`);
  }

  async function open(/** @type {string} */ address) {
    const loaded = pageClient.waitForEvent('Page.loadEventFired', 20_000);
    await pageClient.send('Page.navigate', { url: address });
    await loaded;
  }

  beforeAll(async () => {
    exportDirectory = inject('webExport');
    nextDirectory = mkdtempSync(path.join(tmpdir(), 'giro-web-next-'));
    profileDirectory = mkdtempSync(path.join(tmpdir(), 'giro-chrome-'));
    serving.directory = exportDirectory;

    const started = await startStaticServer(() => serving.directory, {
      respond: (pathname, response) => {
        requests.set(pathname, requestsOf(pathname) + 1);
        return serving.answer?.(pathname, response) ?? false;
      },
    });
    server = started.server;
    port = started.port;

    const startedChrome = await startHeadlessChrome(findChromeBinary(), profileDirectory);
    browserProcess = startedChrome.browserProcess;
    pageClient = await createPageClient(startedChrome.debugPort);
    await pageClient.send('Page.enable');
    await pageClient.send('Runtime.enable');
    await pageClient.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 800,
      deviceScaleFactor: 1,
      mobile: true,
    });
  }, 60_000);

  afterEach(async () => {
    serving.answer = undefined;
    serving.directory = exportDirectory;
    await pageClient.evaluate(
      '(() => { try { sessionStorage.clear(); } catch {} return true; })()',
    );
    await open('about:blank');
    // Nothing a test leaves reaches the next one, also when it fails: the
    // files the browser keeps, service workers and what they keep, storage.
    await pageClient.send('Network.clearBrowserCache');
    for (const host of ['127.0.0.1', 'giro.localhost']) {
      await pageClient.send('Storage.clearDataForOrigin', {
        origin: `http://${host}:${port}`,
        storageTypes: 'all',
      });
    }
    requests.clear();
  });

  afterAll(async () => {
    pageClient?.socket.close();
    await stopChrome(browserProcess);
    if (server) await new Promise((resolve) => server.close(resolve));
    for (const directory of [nextDirectory, profileDirectory]) {
      if (directory) {
        await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      }
    }
  }, 30_000);

  it('reloads when the code is missing, and starts', async () => {
    failEntry(1, 'missing');
    await open(`http://127.0.0.1:${port}/`);
    await pageClient.waitFor(STARTED, 20_000);

    expect(requestsOf('/')).toBe(2);
    // The page's, the one past the browser's copy, and the reloaded page's.
    expect(requestsOf(entryOf(exportDirectory))).toBe(3);
    // A page that started counts no attempts.
    expect(await pageClient.evaluate(`sessionStorage.getItem('${ATTEMPTS_KEY}')`)).toBeNull();
  });

  it('reloads when the page comes in place of the code, which the browser refuses', async () => {
    failEntry(1, 'page');
    await open(`http://127.0.0.1:${port}/`);
    await pageClient.waitFor(STARTED, 20_000);

    expect(requestsOf('/')).toBe(2);
  });

  it('asks again for code the browser kept as the page for a year', async () => {
    // A reload alone takes the kept copy again, never the site's.
    failEntry(1, 'kept');
    await open(`http://127.0.0.1:${port}/`);
    await pageClient.waitFor(STARTED, 20_000);

    expect(requestsOf('/')).toBe(2);
  });

  it('gives up after three reloads, and says so', async () => {
    failEntry(Infinity, 'missing');
    await withScript(quickWaits(50) + IN_ENGLISH, async () => {
      await open(`http://127.0.0.1:${port}/`);
      await pageClient.waitFor(SAID, 20_000);
      expect(requestsOf('/')).toBe(4);
      expect(await pageClient.evaluate(`sessionStorage.getItem('${ATTEMPTS_KEY}')`)).toBe('3');
      expect(
        await pageClient.evaluate(`document.querySelector('.giro-stalled-action').textContent`),
      ).toBe('Try again');
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(requestsOf('/')).toBe(4);

      // The button tries once more, and the page says so again.
      await pressTryAgain();
      await pageClient.waitFor(SAID, 20_000);
      expect(requestsOf('/')).toBe(5);

      // In the language chosen in the app.
      await withScript(
        `localStorage.setItem('preferences', JSON.stringify({ language: 'pt-BR' }));`,
        async () => {
          await open(`http://127.0.0.1:${port}/`);
          await pageClient.waitFor(SAID, 20_000);
          expect(
            await pageClient.evaluate(`document.querySelector('.giro-stalled-action').textContent`),
          ).toBe('Tentar de novo');
        },
      );
    });
  });

  it('reloads when the root layout, which comes after the page, is missing, and starts', async () => {
    // Asked for once the page's code runs, when nothing in the app can catch
    // it yet; missing until the page is loaded again.
    failFile(rootLayoutOf(exportDirectory), Infinity, 'missing', () => requestsOf('/') < 2);
    await withoutCache(async () => {
      await open(`http://127.0.0.1:${port}/`);
      await pageClient.waitFor(STARTED, 20_000);
    });

    expect(requestsOf('/')).toBe(2);
    expect(await pageClient.evaluate(`sessionStorage.getItem('${ATTEMPTS_KEY}')`)).toBeNull();
  });

  it('leaves the app that started after all as it is', async () => {
    // React asks for the root layout again by itself, and the app starts:
    // the reload set for the first failure doesn't come.
    failFile(rootLayoutOf(exportDirectory), 1, 'missing');
    await withoutCache(async () => {
      await open(`http://127.0.0.1:${port}/`);
      await pageClient.waitFor(STARTED, 20_000);
    });
    await pageClient.evaluate('window.giroStayed = true');
    await new Promise((resolve) => setTimeout(resolve, FIRST_WAIT_MS + 1_500));

    expect(await pageClient.evaluate('window.giroStayed === true')).toBe(true);
    expect(requestsOf('/')).toBe(1);
    expect(await pageClient.evaluate(`sessionStorage.getItem('${ATTEMPTS_KEY}')`)).toBeNull();
  });

  it('says so when the root layout never comes', async () => {
    failFile(rootLayoutOf(exportDirectory), Infinity, 'missing');
    await withoutCache(() =>
      withScript(quickWaits(50) + IN_ENGLISH, async () => {
        await open(`http://127.0.0.1:${port}/`);
        await pageClient.waitFor(SAID, 20_000);
      }),
    );
    expect(requestsOf('/')).toBe(4);
  });

  it('leaves a file that fails after the start to the app', async () => {
    await open(`http://127.0.0.1:${port}/`);
    await pageClient.waitFor(STARTED, 20_000);
    await pageClient.evaluate(`(() => {
      window.giroStayed = true;
      const script = document.createElement('script');
      script.src = '/_expo/static/js/web/missing-${'0'.repeat(32)}.js';
      document.head.append(script);
      return true;
    })()`);
    await new Promise((resolve) => setTimeout(resolve, FIRST_WAIT_MS + 1_500));

    expect(await pageClient.evaluate('window.giroStayed === true')).toBe(true);
    expect(requestsOf('/')).toBe(1);
  });

  it('replaces a service worker copy that cannot run, with no newer version', async () => {
    const address = await openWithWorker();
    // As on 17/12/2026: the version installed the page as its code.
    const entry = entryOf(exportDirectory);
    await spoilCopy(entry, readFileSync(path.join(exportDirectory, 'index.html'), 'utf8'));

    await open(address);
    await pageClient.waitFor(STARTED, 20_000);
    expect(await copyOf(entry)).toEqual(
      expect.objectContaining({ type: expect.stringContaining('javascript') }),
    );
  }, 90_000);

  it('replaces the page a service worker kept from another version', async () => {
    const address = await openWithWorker();
    // A deploy that reached the worker's install half done: the page of the
    // version before, whose code this version doesn't have.
    const entry = entryOf(exportDirectory);
    const page = readFileSync(path.join(exportDirectory, 'index.html'), 'utf8');
    const otherEntry = entry.replace(/-[0-9a-f]+\.js$/, `-${'0'.repeat(32)}.js`);
    await spoilCopy('/index.html', page.replace(entry, otherEntry));

    await open(address);
    await pageClient.waitFor(STARTED, 20_000);
    expect((await copyOf('/index.html'))?.text).toContain(entry);
  }, 90_000);

  it('keeps the page a service worker serves when the site cannot be reached', async () => {
    const address = await openWithWorker();
    const entry = entryOf(exportDirectory);
    await spoilCopy(entry, readFileSync(path.join(exportDirectory, 'index.html'), 'utf8'));

    // The site answers only errors: the code can't come, but the page that
    // says so must stay (long enough a wait for each repair to end).
    siteDown();
    await withScript(quickWaits(500), async () => {
      await open(address);
      await pageClient.waitFor(SAID, 30_000);
    });
    expect(await copyOf('/index.html')).not.toBeNull();
  }, 90_000);

  it('tries again with what the site answers by then, in one press', async () => {
    const address = await openWithWorker();
    // The page a service worker kept from another version, while the site
    // answered only errors: every attempt keeps it, and the message shows.
    const entry = entryOf(exportDirectory);
    const page = readFileSync(path.join(exportDirectory, 'index.html'), 'utf8');
    const otherEntry = entry.replace(/-[0-9a-f]+\.js$/, `-${'0'.repeat(32)}.js`);
    await spoilCopy('/index.html', page.replace(entry, otherEntry));
    siteDown();
    await withScript(quickWaits(500) + IN_ENGLISH, async () => {
      await open(address);
      await pageClient.waitFor(SAID, 30_000);
    });

    // The site is back: one press asks for the page again, then opens the app.
    serving.answer = undefined;
    await pressTryAgain();
    await pageClient.waitFor(STARTED, 20_000);
  }, 90_000);

  it('takes the newer version waiting, when the site cannot be reached', async () => {
    const address = await openWithWorker();
    const entry = entryOf(exportDirectory);
    await spoilCopy(entry, readFileSync(path.join(exportDirectory, 'index.html'), 'utf8'));

    // The next version installs and waits, from a page of the site that isn't
    // the app (the app would take it over itself at its safe moment).
    const nextEntry = nextVersion(exportDirectory, nextDirectory);
    serving.directory = nextDirectory;
    await open(`${address}robots.txt`);
    await pageClient.evaluate(`(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      await registration.update();
      return true;
    })()`);
    await pageClient.waitFor(
      `navigator.serviceWorker.getRegistration().then((registration) => registration.waiting !== null)`,
      30_000,
    );
    // The page is on its last attempt: no reload of its own comes after it.
    await pageClient.evaluate(`sessionStorage.setItem('${ATTEMPTS_KEY}', '3'), true`);

    // Then nothing answers: the copies can't be asked for again, only the
    // version waiting, whole in its precache, can start the app. Well before
    // 30 s: asked to take over while the repair still reached the old worker,
    // Chrome waited for that worker to sit idle that long.
    siteDown();
    await open(address);
    await pageClient.waitFor(STARTED, 20_000);
    const running = await pageClient.evaluate(
      `[...document.scripts].map((script) => new URL(script.src || location.href).pathname)`,
    );
    expect(running).toContain(nextEntry);
  }, 90_000);

  it('leaves a service worker copy that cannot run for the version that replaces it', async () => {
    const address = await openWithWorker();
    // As on 17/12/2026: the version installed the page as its code.
    const entry = entryOf(exportDirectory);
    await spoilCopy(entry, readFileSync(path.join(exportDirectory, 'index.html'), 'utf8'));

    // A new version is deployed; the page opens again from the broken copy.
    const nextEntry = nextVersion(exportDirectory, nextDirectory);
    serving.directory = nextDirectory;
    await open(address);
    await pageClient.waitFor(STARTED, 45_000);

    const running = await pageClient.evaluate(
      `[...document.scripts].map((script) => new URL(script.src || location.href).pathname)`,
    );
    expect(running).toContain(nextEntry);
    expect(await pageClient.evaluate(`sessionStorage.getItem('${ATTEMPTS_KEY}')`)).toBeNull();
  }, 90_000);
});
