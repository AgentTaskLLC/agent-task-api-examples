/**
 * The authentication and error contract.
 *
 * These are the tests worth reading first: they define what the API does when you
 * get it WRONG, which is what you will hit before you ever see a 200.
 */
import assert from 'node:assert/strict';
import test, { describe } from 'node:test';

import { get, request } from '../lib/client.mjs';
import { requiresKey } from '../lib/harness.mjs';

describe('authentication', () => {
  test('no credentials → 401', async () => {
    const { status } = await request('GET', '/me', { key: '', raw: true });
    assert.equal(status, 401, 'an unauthenticated request must not be served');
  });

  test('a malformed key → 401, and the response never echoes the key back', async () => {
    const bogus = 'amk_this_is_not_a_real_key_0000000000';
    const { status, body } = await request('GET', '/me', { key: bogus, raw: true });
    assert.equal(status, 401);
    assert.ok(
      !JSON.stringify(body ?? '').includes(bogus),
      'the error body must not reflect the presented credential back to the caller'
    );
  });

  test('a well-formed but unknown key → 401, not 403 or 500', async () => {
    const { status } = await request('GET', '/me', {
      key: `amk_${'0'.repeat(40)}`,
      raw: true,
    });
    assert.equal(status, 401);
  });

  test('errors are JSON with an `error` field', requiresKey, async () => {
    const { status, body, headers } = await request('GET', '/tasks/00000000-0000-0000-0000-000000000000', {
      raw: true,
    });
    assert.ok(status >= 400, `expected an error status, got ${status}`);
    assert.match(headers.get('content-type') || '', /json/);
    assert.ok(
      body && typeof body === 'object' && 'error' in body,
      `error responses carry an "error" field; got ${JSON.stringify(body)}`
    );
  });
});

describe('identity', () => {
  test('GET /me introspects the calling key', requiresKey, async () => {
    const me = await get('/me');
    assert.ok(me && typeof me === 'object', 'GET /me returns an object');
    // The exact shape is documented in the OpenAPI spec; what every caller relies
    // on is that this endpoint tells you WHICH org the key acts for.
    const serialized = JSON.stringify(me);
    assert.ok(serialized.length > 2, 'GET /me must not return an empty object');
  });
});
