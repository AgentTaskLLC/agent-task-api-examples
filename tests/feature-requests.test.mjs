/**
 * Feature requests — the intake endpoint most often called from OUTSIDE the
 * product (a support form, a Slack shortcut, a customer portal).
 */
import assert from 'node:assert/strict';
import test, { describe } from 'node:test';

import { del, get, patch, post, rowsOf, uuidOf } from '../lib/client.mjs';
import { requiresKey, scratchSpaceUuid, unique } from '../lib/harness.mjs';

describe('feature requests', () => {
  test('create → read → triage → delete', requiresKey, async () => {
    const spaceUuid = await scratchSpaceUuid();

    const created = await post('/feature-requests', {
      spaceUuid,
      title: unique('feature-request'),
      description: 'Submitted by the public API example suite.',
      requesterName: 'API Examples',
      requesterEmail: 'api-examples@example.com',
      requesterTeam: 'Docs',
      priority: 'medium',
    });
    const id = uuidOf(created);
    assert.ok(id, `POST /feature-requests returns a uuid: ${JSON.stringify(created)}`);

    const fetched = await get(`/feature-requests/${id}`);
    assert.equal(uuidOf(fetched), id);
    assert.equal(fetched.title, created.title);

    // Triage fields — impact and effort are integers, which is what makes a
    // request sortable once you have a few hundred of them.
    const triaged = await patch(`/feature-requests/${id}`, { priority: 'high', impact: 4, effort: 2 });
    assert.ok(triaged, 'the triage update returns the request');

    const listed = rowsOf(await get('/feature-requests', { query: { spaceUuid, limit: 100 } }));
    assert.ok(listed.some((f) => uuidOf(f) === id), 'the request is listed in its space');

    const { status } = await del(`/feature-requests/${id}`, { raw: true });
    assert.equal(status, 204);
  });

  test('title and spaceUuid are required', requiresKey, async () => {
    const { status } = await post('/feature-requests', { description: 'no title' }, { raw: true });
    assert.ok(status >= 400 && status < 500, `expected a 4xx, got ${status}`);
  });
});
