import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { bundleProblems, readBundle, supabaseHosts } from './check-web-supabase.mjs';

// Made-up projects, built out of pieces like the keys in the other tests.
const host = (/** @type {string} */ name) => [name, 'supabase', 'co'].join('.');
const production = `https://${host('production')}`;
const code = (/** @type {string} */ address) => `var url="${address}";createClient(url,key);`;

describe('check-web-supabase', () => {
  it('finds every project named, once and in lower case', () => {
    expect([
      ...supabaseHosts(`${code(production)} "https://${host('Development').toUpperCase()}/auth"`),
    ]).toEqual([host('production'), host('development')]);
  });

  it('passes when the app talks only to the expected project', () => {
    expect(bundleProblems(production, [code(production), '<html></html>'])).toEqual([]);
    expect(bundleProblems(`${production}/`, [code(production)])).toEqual([]);
  });

  it('fails when the app has no project', () => {
    const problems = bundleProblems(production, ['console.log("no accounts")']);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('does not contain');
  });

  it('fails when the app has another project, also beside the expected one', () => {
    const development = `https://${host('development')}`;
    expect(bundleProblems(production, [code(development)])).toHaveLength(2);
    const problems = bundleProblems(production, [code(production), code(development)]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('1 other Supabase project');
  });

  it('fails without an address, on a local one, and on something else', () => {
    expect(bundleProblems(undefined, [code(production)])).toHaveLength(1);
    expect(bundleProblems('', [code(production)])).toHaveLength(1);
    expect(bundleProblems('http://127.0.0.1:54321', [code('http://127.0.0.1:54321')])).toEqual([
      'EXPO_PUBLIC_SUPABASE_URL is not an https address.',
    ]);
    expect(bundleProblems('not an address', [])).toHaveLength(1);
  });

  it('never repeats an address in what it says', () => {
    const problems = bundleProblems(production, [code(`https://${host('development')}`)]);
    expect(problems.join('\n')).not.toMatch(/production|development/);
  });

  it('reads the code and pages of a built app, in every folder', () => {
    const folder = mkdtempSync(path.join(tmpdir(), 'giro-bundle-'));
    try {
      mkdirSync(path.join(folder, '_expo/static/js/web'), { recursive: true });
      writeFileSync(path.join(folder, '_expo/static/js/web/entry-0000.js'), code(production));
      writeFileSync(path.join(folder, 'index.html'), '<html></html>');
      writeFileSync(path.join(folder, 'icon.png'), 'not text');
      expect(readBundle(folder).sort()).toEqual(['<html></html>', code(production)]);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});

describe('the web deploy workflow', () => {
  const workflow = readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), '../.github/workflows/web-deploy.yml'),
    'utf8',
  );

  it('pins every action by its commit and wrangler by its version', () => {
    const actions = [...workflow.matchAll(/uses:\s*(\S+)/g)].map((match) => match[1]);
    expect(actions.length).toBeGreaterThan(0);
    for (const action of actions) expect(action).toMatch(/@[0-9a-f]{40}$/);
    expect(workflow).toMatch(/wrangler@\d+\.\d+\.\d+ pages deploy/);
  });

  it('publishes only main, checks the built app, and reads nothing it does not need', () => {
    expect(workflow).toContain("github.ref != 'refs/heads/main'");
    expect(workflow).toContain('node scripts/check-secrets.mjs --dist');
    expect(workflow).toContain('node scripts/check-web-supabase.mjs');
    expect(workflow).toContain('EXPO_NO_DOTENV: 1');
    expect(workflow).toMatch(/permissions:\n\s+contents: read/);
  });
});
