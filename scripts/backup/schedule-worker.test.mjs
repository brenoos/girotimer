import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import worker, { DISPATCH, dispatchBackup } from './schedule-worker.mjs';

// Made up for the tests, out of pieces.
const token = ['test', 'token', 'not', 'real'].join('-');

/** A GitHub that answers with the statuses given, one per request. */
const github = (...statuses) => {
  const requests = [];
  const fetch = async (url, init) => {
    requests.push({ url, ...init });
    const status = statuses[requests.length - 1] ?? 204;
    if (status === 'offline') throw new TypeError('fetch failed');
    return new Response(status === 204 ? null : 'Bad credentials', { status });
  };
  return { fetch, requests, wait: async () => {} };
};

describe('the Worker that starts the backup', () => {
  it('asks GitHub to back up production from main', async () => {
    const tools = github(204);
    await dispatchBackup({ GITHUB_TOKEN: token }, tools);
    expect(tools.requests).toHaveLength(1);
    const [request] = tools.requests;
    expect(request.url).toBe(
      'https://api.github.com/repos/brenoos/giro/actions/workflows/backup.yml/dispatches',
    );
    expect(request.method).toBe('POST');
    expect(request.headers.Authorization).toBe(`Bearer ${token}`);
    expect(JSON.parse(request.body)).toEqual({ ref: 'main', inputs: { source: 'prod' } });
  });

  it('names an input the workflow has, and a choice it offers', () => {
    const workflow = readFileSync(
      new URL('../../.github/workflows/backup.yml', import.meta.url),
      'utf8',
    );
    expect(DISPATCH.url).toContain('/workflows/backup.yml/');
    expect(workflow).toMatch(/workflow_dispatch:\n\s+inputs:\n\s+source:/);
    expect(workflow).toContain('options: [prod, dev]');
  });

  it('tries again when GitHub fails or can’t be reached', async () => {
    const tools = github(502, 'offline', 204);
    await dispatchBackup({ GITHUB_TOKEN: token }, tools);
    expect(tools.requests).toHaveLength(3);
  });

  it('fails after three tries, saying why', async () => {
    const tools = github(503, 503, 503);
    await expect(dispatchBackup({ GITHUB_TOKEN: token }, tools)).rejects.toThrow(
      'No backup was started. GitHub answered 503',
    );
    expect(tools.requests).toHaveLength(3);
  });

  it('doesn’t try again when the token is refused, nor repeat it', async () => {
    const tools = github(401);
    const failure = dispatchBackup({ GITHUB_TOKEN: token }, tools);
    await expect(failure).rejects.toThrow('GitHub answered 401: Bad credentials');
    await expect(failure).rejects.not.toThrow(token);
    expect(tools.requests).toHaveLength(1);
  });

  it('fails without a token, asking nothing of GitHub', async () => {
    const tools = github();
    await expect(dispatchBackup({}, tools)).rejects.toThrow('GITHUB_TOKEN is not set');
    expect(tools.requests).toHaveLength(0);
  });

  it('starts what the fallback looks for', () => {
    const workflow = readFileSync(
      new URL('../../.github/workflows/backup.yml', import.meta.url),
      'utf8',
    );
    expect(workflow).toContain("run-name: Backup of ${{ inputs.source || 'prod' }}");
    expect(workflow).toContain('select(.displayTitle == "Backup of prod")');
  });

  it('is what Cloudflare’s cron calls', () => {
    expect(typeof worker.scheduled).toBe('function');
  });
});
