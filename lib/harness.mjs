/**
 * Shared test plumbing: credential gating, a scratch space to work in, unique
 * naming, and cleanup that runs even when a test fails.
 */
import { after } from 'node:test';

import { apiKey, baseUrl, del, get, rowsOf, uuidOf } from './client.mjs';

/** Every object these tests create is named with this prefix, so a stray one is obvious. */
export const PREFIX = 'apitest';

/**
 * Tests SKIP rather than FAIL when no key is present, so you can clone this repo
 * and read a green run before you have credentials. A skipped run proves nothing
 * about the API — that is the point of the banner printed in `run.mjs`.
 */
export const hasKey = Boolean(apiKey());
export const requiresKey = { skip: hasKey ? false : 'set AGENT_TASK_API_KEY to run against a live API' };

/** Collision-proof names, so parallel runs (CI + a laptop) never fight. */
export function unique(label) {
  const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
  const salt = Math.random().toString(36).slice(2, 8);
  return `${PREFIX} ${label} ${stamp}-${salt}`;
}

/**
 * A space to create things in. Prefers AGENT_TASK_SPACE_UUID; otherwise the first
 * space the key can see. Cached so 40+ tests cost one request.
 */
let spacePromise = null;
export function scratchSpaceUuid() {
  if (!spacePromise) {
    spacePromise = (async () => {
      const pinned = (process.env.AGENT_TASK_SPACE_UUID || '').trim();
      if (pinned) return pinned;
      const spaces = rowsOf(await get('/spaces', { query: { limit: 1 } }));
      if (!spaces.length) {
        throw new Error(
          'This API key can see no spaces, so there is nowhere to create test data. ' +
            'Grant the key a space, or set AGENT_TASK_SPACE_UUID.'
        );
      }
      return uuidOf(spaces[0]);
    })();
  }
  return spacePromise;
}

/**
 * Register a resource for deletion at the end of the file's run.
 *
 * Cleanup is best-effort and NEVER fails the suite: a delete that 404s because the
 * test already deleted it is success, and a cleanup error that masks the real
 * assertion failure above it wastes everyone's time. Failures are logged loudly
 * enough to notice, because leaked test data in a customer workspace is rude.
 */
const trash = [];
export function cleanupLater(path) {
  trash.push(path);
}

after(async () => {
  // Reverse order: children before parents, so a task delete does not orphan a
  // comment delete that was queued earlier.
  for (const path of trash.reverse()) {
    try {
      await del(path);
    } catch (err) {
      if (err?.status === 404) continue;
      console.error(`  ! cleanup failed for ${path}: ${err?.status ?? ''} ${err?.message ?? err}`);
    }
  }
  trash.length = 0;
});

/** Printed once per run so a reader knows what was actually exercised. */
export function banner() {
  const key = apiKey();
  return [
    `base : ${baseUrl()}`,
    `key  : ${key ? `${key.slice(0, 8)}… (${key.length} chars)` : 'ABSENT — live tests will be skipped'}`,
  ].join('\n');
}
