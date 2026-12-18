// What the tests that open the web app in Chrome share: the app exported once
// for all of them (`web-export.setup.mjs`), a local server for it that answers
// as Cloudflare Pages does, and a headless Chrome driven through the DevTools
// protocol.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT_DIRECTORY = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const APPLICATION_DIRECTORY = path.join(ROOT_DIRECTORY, 'apps/app');

/** @param {string} language */
export const readTranslations = (language) =>
  JSON.parse(readFileSync(path.join(APPLICATION_DIRECTORY, `src/i18n/${language}.json`), 'utf8'));

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

export function findChromeBinary() {
  const candidates = [
    process.env.CHROME_BIN,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }

  for (const command of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    try {
      const resolved = execFileSync('which', [command], { encoding: 'utf8' }).trim();
      if (resolved) return resolved;
    } catch {
      // Try next browser binary name.
    }
  }

  throw new Error('No Chrome or Chromium binary found for the web tests.');
}

export function buildCleanEnvironment() {
  const environment = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (!name.startsWith('EXPO_PUBLIC_') && value !== undefined) {
      environment[name] = value;
    }
  }
  environment.CI = '1';
  environment.EXPO_NO_DOTENV = '1';
  return environment;
}

/** Exports the web app, with no account and no keys, into a new folder, and says where. */
export function exportWebApplication() {
  const directory = mkdtempSync(path.join(tmpdir(), 'giro-web-export-'));
  execFileSync(
    process.execPath,
    [
      path.join(ROOT_DIRECTORY, 'scripts/run-expo.mjs'),
      'export',
      '-p',
      'web',
      '--output-dir',
      directory,
    ],
    { cwd: ROOT_DIRECTORY, env: buildCleanEnvironment(), stdio: 'pipe' },
  );
  return directory;
}

/** The CSP an export is served with over http (public/serve.json): _headers' own, for http. */
const LOCAL_POLICY = /** @type {{ headers: { headers: { key: string, value: string }[] }[] }} */ (
  JSON.parse(readFileSync(path.join(APPLICATION_DIRECTORY, 'public/serve.json'), 'utf8'))
).headers
  .flatMap((rule) => rule.headers)
  .find((header) => header.key === 'Content-Security-Policy')?.value;
if (!LOCAL_POLICY) throw new Error('public/serve.json has no Content-Security-Policy.');

/**
 * Of the headers Pages adds (public/_headers), the ones the tests need:
 * isolation for SQLite, nosniff, and the CSP (as serve.json has it, for http).
 */
export const PAGE_HEADERS = {
  'Content-Security-Policy': LOCAL_POLICY,
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
};

/**
 * Serves an export as Pages does: a missing file of the app is a 404, any
 * other address is the page. `directory` may be a function, to change version
 * between requests; `respond(pathname, response)` may answer a request first
 * (returning true), as a deploy under way would.
 * @param {string | (() => string)} directory
 * @param {{ respond?: (pathname: string, response: import('node:http').ServerResponse) => boolean }} [options]
 */
export function startStaticServer(directory, { respond } = {}) {
  return new Promise((resolve, reject) => {
    const server = createServer((request, response) => {
      const root = typeof directory === 'function' ? directory() : directory;
      const requestUrl = new URL(request.url ?? '/', 'http://127.0.0.1');
      const pathname = decodeURIComponent(requestUrl.pathname);
      if (respond?.(pathname, response)) return;
      const relativePath = pathname.replace(/^\/+/, '');
      let filePath = path.join(root, relativePath || 'index.html');

      if (!filePath.startsWith(root)) {
        response.writeHead(403);
        response.end();
        return;
      }

      if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
        if (pathname.startsWith('/_expo/') || pathname.startsWith('/assets/')) {
          response.writeHead(404, { ...PAGE_HEADERS, 'Cache-Control': 'no-store' });
          response.end();
          return;
        }
        filePath = path.join(root, 'index.html');
      }

      const extension = path.extname(filePath).toLowerCase();
      response.writeHead(200, {
        ...PAGE_HEADERS,
        'Content-Type': CONTENT_TYPES[extension] ?? 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      response.end(readFileSync(filePath));
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('Could not bind local HTTP server.'));
        return;
      }
      resolve({ server, port: address.port });
    });
  });
}

/** @param {string} chromeBinary @param {string} profileDirectory */
export function startHeadlessChrome(chromeBinary, profileDirectory) {
  return new Promise((resolve, reject) => {
    const browserProcess = spawn(
      chromeBinary,
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-gpu',
        '--no-first-run',
        '--no-default-browser-check',
        `--user-data-dir=${profileDirectory}`,
        '--remote-debugging-port=0',
        // A computer's mouse, on every system. Headless on Linux (CI) has no
        // input device at all, so `(hover: hover) and (pointer: fine)` failed
        // and the app took the computer for a tablet (`hasKeyboard` false:
        // no shortcuts menu). Touch emulation still makes it a finger.
        '--blink-settings=primaryPointerType=4,availablePointerTypes=4,primaryHoverType=2,availableHoverTypes=2',
        'about:blank',
      ],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    );

    let stderrOutput = '';
    let settled = false;

    // On a computer the test files start their Chrome at once, and on CI's
    // small runner one took more than 15 s even alone. Within the hooks' 60 s.
    const timeoutHandle = setTimeout(() => {
      if (!settled) {
        settled = true;
        browserProcess.kill('SIGKILL');
        reject(new Error(`Chrome did not start DevTools in time:\n${stderrOutput}`));
      }
    }, 45_000);

    browserProcess.stderr.on('data', (chunk) => {
      stderrOutput += chunk.toString();
      const match = stderrOutput.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
      if (match && !settled) {
        settled = true;
        clearTimeout(timeoutHandle);
        resolve({ browserProcess, debugPort: Number(match[1]) });
      }
    });

    browserProcess.on('exit', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timeoutHandle);
        reject(new Error(`Chrome exited early with code ${code}:\n${stderrOutput}`));
      }
    });
  });
}

/** @param {number} debugPort */
export async function createPageClient(debugPort) {
  const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
  const targets = await response.json();
  const pageTarget = targets.find(
    (target) => target.type === 'page' && target.webSocketDebuggerUrl,
  );
  if (!pageTarget) throw new Error('No inspectable page target found in headless Chrome.');

  const socket = new globalThis.WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });

  let nextMessageId = 1;
  const pendingRequests = new Map();
  const eventListeners = new Map();

  socket.addEventListener('message', (event) => {
    const payload = JSON.parse(String(event.data));
    if (payload.id && pendingRequests.has(payload.id)) {
      const { resolve, reject } = pendingRequests.get(payload.id);
      pendingRequests.delete(payload.id);
      if (payload.error) {
        reject(new Error(payload.error.message));
      } else {
        resolve(payload.result);
      }
      return;
    }
    if (payload.method && eventListeners.has(payload.method)) {
      const listeners = eventListeners.get(payload.method);
      eventListeners.delete(payload.method);
      for (const listener of listeners) listener(payload.params ?? {});
    }
  });

  function waitForEvent(method, timeoutMs = 15_000) {
    return new Promise((resolve, reject) => {
      const timeoutHandle = setTimeout(() => {
        reject(new Error(`Timed out waiting for CDP event: ${method}`));
      }, timeoutMs);
      const listeners = eventListeners.get(method) ?? [];
      listeners.push((parameters) => {
        clearTimeout(timeoutHandle);
        resolve(parameters);
      });
      eventListeners.set(method, listeners);
    });
  }

  function send(method, parameters = {}) {
    const id = nextMessageId++;
    return new Promise((resolve, reject) => {
      pendingRequests.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params: parameters }));
    });
  }

  async function evaluate(expression) {
    const result = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result.exceptionDetails) {
      throw new Error(
        result.exceptionDetails.exception?.description ?? result.exceptionDetails.text,
      );
    }
    return result.result.value;
  }

  async function waitFor(predicateExpression, timeoutMs = 15_000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const matched = await evaluate(predicateExpression);
      if (matched) return matched;
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    throw new Error(`Timed out waiting for: ${predicateExpression}`);
  }

  async function waitFrames(count = 2) {
    await evaluate(
      `new Promise((resolve) => {
        let remaining = ${count};
        const step = () => {
          remaining -= 1;
          if (remaining <= 0) resolve(true);
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      })`,
    );
  }

  return { socket, send, waitForEvent, evaluate, waitFor, waitFrames };
}

/** Ends Chrome and waits for it: until it exits it still writes to its profile. */
export async function stopChrome(browserProcess) {
  if (!browserProcess || browserProcess.exitCode !== null || browserProcess.signalCode !== null) {
    return;
  }
  await new Promise((resolve) => {
    const killTimeout = setTimeout(() => browserProcess.kill('SIGKILL'), 2_000);
    browserProcess.once('exit', () => {
      clearTimeout(killTimeout);
      resolve();
    });
    browserProcess.kill('SIGTERM');
  });
}

/**
 * Serves the exported app and opens a headless Chrome on a blank page, with
 * reduced motion. `close` takes it all down again.
 * @param {string} exportDirectory
 */
export async function openBrowser(exportDirectory) {
  const profileDirectory = mkdtempSync(path.join(tmpdir(), 'giro-chrome-'));
  const { server, port } = await startStaticServer(exportDirectory);
  const { browserProcess, debugPort } = await startHeadlessChrome(
    findChromeBinary(),
    profileDirectory,
  );
  const page = await createPageClient(debugPort);
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  });

  async function close() {
    try {
      page.socket.close();
    } catch {
      // Ignore socket teardown errors.
    }
    await stopChrome(browserProcess);
    await new Promise((resolve) => server.close(resolve));
    // Chrome's helper processes can outlive it for a moment, still writing.
    await rm(profileDirectory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }

  return { page, origin: `http://127.0.0.1:${port}`, close };
}
