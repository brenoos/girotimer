import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  deployProblems,
  fileProblem,
  missingFiles,
  missingProblem,
  precachedPaths,
  waitForBuild,
} from './check-web-deploy.mjs';

const ENTRY = `/_expo/static/js/web/index-${'a'.repeat(32)}.js`;
const WORKER = `self.__WB_MANIFEST_SEEN=1;e.precacheAndRoute([{url:"index.html",revision:"1"},{url:"theme.js",revision:"2"},{url:"${ENTRY.slice(1)}",revision:"3"},{url:"assets/fonts/Manrope.ttf",revision:"4"}],{})`;

/** A site as Pages serves it after a good deploy, with `changes` to some addresses. */
function site(
  /** @type {Record<string, Partial<{ status: number, type: string, cacheControl: string, body: string }>>} */ changes = {},
) {
  /** @type {Record<string, { status: number, type: string, cacheControl: string, body: string }>} */
  const answers = {
    '/sw.js': {
      status: 200,
      type: 'application/javascript',
      cacheControl: 'no-cache',
      body: WORKER,
    },
    '/': { status: 200, type: 'text/html; charset=utf-8', cacheControl: 'no-cache', body: '' },
    '/index.html': {
      status: 200,
      type: 'text/html; charset=utf-8',
      cacheControl: 'no-cache',
      body: '',
    },
    '/theme.js': {
      status: 200,
      type: 'application/javascript',
      cacheControl: 'no-cache',
      body: '',
    },
    [ENTRY]: { status: 200, type: 'application/javascript', cacheControl: 'immutable', body: '' },
    '/assets/fonts/Manrope.ttf': {
      status: 200,
      type: 'font/ttf',
      cacheControl: 'immutable',
      body: '',
    },
  };
  // The addresses that exist in no version, by folder.
  for (const name of ['missingCode', 'missingImage']) {
    answers[name] = { status: 404, type: 'text/html', cacheControl: 'no-store', body: '' };
  }
  for (const [pathname, change] of Object.entries(changes)) {
    answers[pathname] = { ...answers[pathname], ...change };
  }
  /** @type {import('./check-web-deploy.mjs').Ask} */
  return async (address) => {
    const { pathname } = new URL(address);
    const missing = pathname.startsWith('/assets/') ? 'missingImage' : 'missingCode';
    const answer = answers[pathname.includes('/giro-missing-') ? missing : pathname];
    if (!answer) throw new Error(`Not asked for in the test: ${address}`);
    return { ...answer, text: async () => answer.body };
  };
}

/** No wait between the answers asked again. */
const QUICKLY = { waitMs: 0 };

describe('the check after a web deploy', () => {
  it('reads the files a service worker keeps', () => {
    expect(precachedPaths(WORKER)).toEqual([
      '/index.html',
      '/theme.js',
      ENTRY,
      '/assets/fonts/Manrope.ttf',
    ]);
  });

  it('asks for missing files by new names each time, in each folder with a 404 page', () => {
    // A site without the 404 pages keeps the page under the name asked for.
    const [code, image] = missingFiles('1');
    expect(code).toMatch(/^\/_expo\/static\/js\/web\/giro-missing-1\.js$/);
    expect(image).toMatch(/^\/assets\/giro-missing-1\.png$/);
    expect(missingFiles('1')).not.toEqual(missingFiles('2'));
  });

  it('passes a site whose files are what their names say', async () => {
    expect(await deployProblems('https://giro.test', site(), QUICKLY)).toEqual([]);
  });

  it('finds the page kept in place of the code, as on 17/12/2026', async () => {
    const problems = await deployProblems(
      'https://giro.test',
      site({ [ENTRY]: { type: 'text/html; charset=utf-8' } }),
      QUICKLY,
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(ENTRY);
  });

  it('finds a missing file answered with the page, or with a 404 that can be kept', async () => {
    const problems = await deployProblems(
      'https://giro.test',
      site({
        missingCode: { status: 200, cacheControl: 'public, max-age=31536000, immutable' },
        missingImage: { cacheControl: 'public, max-age=31536000, immutable' },
      }),
      QUICKLY,
    );
    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain('answers 200');
    expect(problems[1]).toContain('can be kept');
  });

  it("asks again for a file that is wrong while the deploy spreads, and takes the build's files", async () => {
    // The first answer comes from the deployment before, which lacks the file.
    const answers = site();
    let asked = 0;
    /** @type {string[]} */
    const paths = [];
    /** @type {import('./check-web-deploy.mjs').Ask} */
    const request = async (address) => {
      const { pathname } = new URL(address);
      paths.push(pathname);
      if (pathname === ENTRY && (asked += 1) === 1) {
        return { status: 404, type: 'text/html', cacheControl: 'no-store', text: async () => '' };
      }
      return answers(address);
    };
    expect(
      await deployProblems('https://giro.test', request, { ...QUICKLY, files: [ENTRY] }),
    ).toEqual([]);
    expect(asked).toBe(2);
    // The build's list: the site's service worker isn't asked for.
    expect(paths).not.toContain('/sw.js');
  });

  it('finds a site with no service worker, or files that answer something else', async () => {
    expect(
      await deployProblems('https://giro.test', site({ '/sw.js': { status: 404 } }), QUICKLY),
    ).toEqual(['https://giro.test/sw.js names no files of the app.']);
    expect(fileProblem('/theme.js', { status: 404, type: 'text/html' })).toContain('404');
    expect(fileProblem('/', { status: 200, type: 'application/javascript' })).toContain(
      'text/html',
    );
    expect(fileProblem('/icon.webp', { status: 200, type: 'text/html' })).toContain('text/html');
    expect(fileProblem('/icon.webp', { status: 200, type: 'image/webp' })).toBeNull();
    expect(
      missingProblem('/assets/x.png', { status: 404, type: 'text/html', cacheControl: 'no-store' }),
    ).toBeNull();
  });

  it('waits for the site to serve the build just published', async () => {
    let asked = 0;
    /** @type {import('./check-web-deploy.mjs').Ask} */
    const request = async () => {
      asked += 1;
      const body = asked < 3 ? 'the version before' : WORKER;
      return {
        status: 200,
        type: 'application/javascript',
        cacheControl: '',
        text: async () => body,
      };
    };
    expect(await waitForBuild('https://giro.test', WORKER, request, { waitMs: 0 })).toBe(true);
    expect(asked).toBe(3);
    expect(
      await waitForBuild('https://giro.test', 'another build', request, { tries: 2, waitMs: 0 }),
    ).toBe(false);
  });

  it('runs after every production deploy', () => {
    const workflow = readFileSync(
      path.join(
        path.dirname(fileURLToPath(import.meta.url)),
        '../.github/workflows/web-deploy.yml',
      ),
      'utf8',
    );
    expect(workflow).toContain(
      'node scripts/check-web-deploy.mjs https://girotimer.app apps/app/dist',
    );
  });
});
