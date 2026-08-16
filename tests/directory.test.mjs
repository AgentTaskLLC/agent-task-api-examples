/**
 * The read-only directory endpoints — spaces and users — plus the pagination
 * contract every list endpoint in this API shares (`limit` + `offset`).
 */
import assert from 'node:assert/strict';
import test, { describe } from 'node:test';

import { get, rowsOf, uuidOf } from '../lib/client.mjs';
import { requiresKey, scratchSpaceUuid } from '../lib/harness.mjs';

describe('spaces', () => {
  test('GET /spaces lists the spaces the key can reach', requiresKey, async () => {
    const spaces = rowsOf(await get('/spaces', { query: { limit: 10 } }));
    assert.ok(Array.isArray(spaces), 'a list endpoint returns rows');
    for (const space of spaces) {
      assert.ok(uuidOf(space), `every space carries a uuid: ${JSON.stringify(space)}`);
    }
  });

  test('GET /spaces/{spaceUuid} returns the one space', requiresKey, async () => {
    const spaceUuid = await scratchSpaceUuid();
    const space = await get(`/spaces/${spaceUuid}`);
    assert.equal(uuidOf(space), spaceUuid, 'the space fetched by uuid is the one asked for');
  });

  test('an unknown space uuid is a 404, not an empty 200', requiresKey, async () => {
    const { status } = await get('/spaces/00000000-0000-0000-0000-000000000000', { raw: true });
    assert.equal(status, 404);
  });
});

describe('users', () => {
  test('GET /users lists organization members', requiresKey, async () => {
    const users = rowsOf(await get('/users', { query: { limit: 10 } }));
    assert.ok(Array.isArray(users));
    assert.ok(users.length >= 1, 'an org with an API key has at least one member');
  });
});

describe('pagination', () => {
  test('limit caps the page size', requiresKey, async () => {
    const page = rowsOf(await get('/users', { query: { limit: 1 } }));
    assert.ok(page.length <= 1, `limit=1 returned ${page.length} rows`);
  });

  test('offset advances the window rather than repeating it', requiresKey, async () => {
    const two = rowsOf(await get('/users', { query: { limit: 2, offset: 0 } }));
    if (two.length < 2) return; // single-member org: nothing to prove here
    const second = rowsOf(await get('/users', { query: { limit: 1, offset: 1 } }));
    assert.equal(
      uuidOf(second[0]),
      uuidOf(two[1]),
      'offset=1 must return the row that came second at offset=0'
    );
  });
});
