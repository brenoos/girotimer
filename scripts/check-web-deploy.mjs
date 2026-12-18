// After a web deploy (docs/RELEASE.md, "Web"): the site serves the build just
// published, every file of the app is what its name says, and a missing one is
// a 404 that nobody keeps. On 17/12/2026 a deploy answered the new code's
// address with the page, kept for a year in its place: a blank screen. What the
// check sees is the part of Cloudflare's network it reaches.
//
//   node scripts/check-web-deploy.mjs https://girotimer.app [apps/app/dist]
//
// With the build's folder it first waits for the site to serve that build's
// service worker.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Addresses that exist in no version, one in each folder that has a 404 page.
 * New ones each time: a site without those pages answers with the page, which
 * the edge then keeps under that address for a year.
 * @param {string} [mark]
 */
export function missingFiles(mark = `${Date.now()}`) {
  return [`/_expo/static/js/web/giro-missing-${mark}.js`, `/assets/giro-missing-${mark}.png`];
}

const TYPES = {
  '.html': 'text/html',
  '.js': 'javascript',
  '.json': 'json',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.ico': 'image/',
  '.ttf': 'font/',
};

/** The addresses a service worker keeps (its precache), from its text. @param {string} workerText */
export function precachedPaths(workerText) {
  return [...workerText.matchAll(/\burl:\s*"([^"]+)"/g)].map(
    (match) => `/${match[1].replace(/^\.?\//, '')}`,
  );
}

/**
 * Why a file's answer is wrong; null when it is right.
 * @param {string} pathname
 * @param {{ status: number, type: string }} answer
 */
export function fileProblem(pathname, { status, type }) {
  if (status !== 200) return `${pathname} answers ${status}.`;
  const expected = pathname.endsWith('/')
    ? 'text/html'
    : TYPES[/** @type {keyof typeof TYPES} */ (path.extname(pathname))];
  if (expected ? type.includes(expected) : !type.includes('text/html')) return null;
  return `${pathname} answers ${type || 'with no type'}${expected ? `, not ${expected}` : ''}.`;
}

/**
 * Why the answer to a file that doesn't exist is wrong; null when it is a 404 nobody keeps.
 * @param {string} pathname
 * @param {{ status: number, type: string, cacheControl: string }} answer
 */
export function missingProblem(pathname, { status, type, cacheControl }) {
  if (status !== 404) {
    return `${pathname}, which doesn't exist, answers ${status} ${type}: a file missing there would be kept as that.`;
  }
  if (!cacheControl.includes('no-store')) {
    return `${pathname}, which doesn't exist, answers a 404 that can be kept (${cacheControl || 'no Cache-Control'}).`;
  }
  return null;
}

/**
 * @typedef {{ status: number, type: string, cacheControl: string, text: () => Promise<string> }} Answer
 * @typedef {(address: string) => Promise<Answer>} Ask
 */

/** Asks the site, past no cache of its own (Node keeps none). @type {Ask} */
export async function ask(address) {
  const response = await fetch(address, {
    redirect: 'follow',
    headers: { 'User-Agent': 'giro-deploy-check' },
  });
  const body = await response.arrayBuffer();
  return {
    status: response.status,
    type: response.headers.get('Content-Type') ?? '',
    cacheControl: response.headers.get('Cache-Control') ?? '',
    text: async () => new TextDecoder().decode(body),
  };
}

/**
 * Everything wrong with the site; empty when nothing is. The files are the
 * build's (its service worker's), else the ones the site's service worker
 * names. While a deploy spreads, an address can still reach the deployment
 * before (a 404 there passes in seconds): a file is reported only if it is
 * still wrong after `tries` answers, `waitMs` apart.
 * @param {string} site
 * @param {Ask} [request]
 * @param {{ files?: string[], tries?: number, waitMs?: number }} [options]
 */
export async function deployProblems(
  site,
  request = ask,
  { files, tries = 4, waitMs = 10_000 } = {},
) {
  let paths = files;
  if (!paths) {
    const worker = await request(`${site}/sw.js`);
    paths = worker.status === 200 ? precachedPaths(await worker.text()) : [];
  }
  if (paths.length === 0) return [`${site}/sw.js names no files of the app.`];

  /** @param {string} pathname @param {(pathname: string, answer: Answer) => string | null} problemOf */
  async function lastProblem(pathname, problemOf) {
    let problem = null;
    for (let attempt = 0; attempt < tries; attempt += 1) {
      if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
      problem = problemOf(pathname, await request(`${site}${pathname}`));
      if (!problem) return null;
    }
    return problem;
  }

  const problems = [];
  for (const pathname of ['/', ...paths]) {
    const problem = await lastProblem(pathname, fileProblem);
    if (problem) problems.push(problem);
  }
  for (const pathname of missingFiles()) {
    const problem = await lastProblem(pathname, missingProblem);
    if (problem) problems.push(problem);
  }
  return problems;
}

/**
 * Waits for the site to serve the build's service worker; false if it never does.
 * @param {string} site @param {string} expected @param {Ask} [request]
 */
export async function waitForBuild(
  site,
  expected,
  request = ask,
  { tries = 18, waitMs = 10_000 } = {},
) {
  for (let attempt = 0; attempt < tries; attempt += 1) {
    const worker = await request(`${site}/sw.js`);
    if (worker.status === 200 && (await worker.text()) === expected) return true;
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
  return false;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const site = process.argv[2]?.replace(/\/+$/, '');
  const folder = process.argv[3];
  if (!site || !/^https?:\/\//.test(site)) {
    console.error('Usage: node scripts/check-web-deploy.mjs https://girotimer.app [apps/app/dist]');
    process.exit(2);
  }
  /** @type {string[]} */
  let problems = [];
  /** @type {string[] | undefined} */
  let files;
  if (folder) {
    const workerFile = path.join(folder, 'sw.js');
    if (!existsSync(workerFile)) {
      console.error(`::error::No service worker at ${workerFile}: run build:web first.`);
      process.exit(2);
    }
    const worker = readFileSync(workerFile, 'utf8');
    files = precachedPaths(worker);
    if (!(await waitForBuild(site, worker))) {
      problems.push(`${site} still serves another build's service worker after 3 minutes.`);
    }
  }
  if (problems.length === 0) problems = await deployProblems(site, ask, { files });
  for (const problem of problems) console.error(`::error::${problem}`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      problems.length === 0
        ? `\n### ${site}: every file of the app is what its name says, and a missing one is a 404\n`
        : `\n### ${site} serves files wrong (docs/RELEASE.md, "Web")\n\n${problems.map((problem) => `- ${problem}`).join('\n')}\n`,
    );
  }
  if (problems.length > 0) process.exit(1);
  console.log(`${site}: every file of the app is what its name says, and a missing one is a 404.`);
}
