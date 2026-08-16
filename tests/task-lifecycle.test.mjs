/**
 * The core lifecycle: create a task, read it back, change it, move it through the
 * status set, claim it, then delete it.
 *
 * If you only copy one file from this repo, copy this one.
 */
import assert from 'node:assert/strict';
import test, { describe } from 'node:test';

import { del, get, patch, post, rowsOf, uuidOf } from '../lib/client.mjs';
import { cleanupLater, requiresKey, scratchSpaceUuid, unique } from '../lib/harness.mjs';

/** The canonical status set, as published in the OpenAPI document. */
const STATUSES = ['backlog', 'todo', 'in_progress', 'done', 'canceled', 'duplicate'];

describe('task lifecycle', () => {
  test('create → read → update → delete', requiresKey, async () => {
    const spaceUuid = await scratchSpaceUuid();

    // CREATE — spaceUuid and title are the only required fields.
    const created = await post('/tasks', {
      spaceUuid,
      title: unique('lifecycle'),
      description: 'Created by the public API example suite.',
      status: 'todo',
      priority: 'medium',
    });
    const id = uuidOf(created);
    assert.ok(id, `POST /tasks returns the created task with a uuid: ${JSON.stringify(created)}`);
    cleanupLater(`/tasks/${id}`);

    // READ — the task comes back with what we sent.
    const fetched = await get(`/tasks/${id}`);
    assert.equal(uuidOf(fetched), id);
    assert.equal(fetched.title, created.title, 'the title round-trips unchanged');

    // UPDATE — PATCH is partial: fields you omit are left alone.
    const newTitle = `${created.title} (edited)`;
    const updated = await patch(`/tasks/${id}`, { title: newTitle });
    assert.equal(updated.title, newTitle);
    const reread = await get(`/tasks/${id}`);
    assert.equal(reread.title, newTitle, 'the update persisted, not just echoed');
    assert.equal(
      reread.description,
      fetched.description,
      'a partial update must not blank the fields it did not mention'
    );

    // DELETE — 204, and the task is then gone.
    const { status } = await del(`/tasks/${id}`, { raw: true });
    assert.equal(status, 204, 'DELETE returns 204 No Content');
    const { status: afterDelete } = await get(`/tasks/${id}`, { raw: true });
    assert.equal(afterDelete, 404, 'a deleted task is no longer readable');
  });

  test('every documented status is accepted', requiresKey, async () => {
    const spaceUuid = await scratchSpaceUuid();
    const task = await post('/tasks', { spaceUuid, title: unique('statuses') });
    const id = uuidOf(task);
    cleanupLater(`/tasks/${id}`);

    for (const status of STATUSES) {
      const updated = await patch(`/tasks/${id}`, { status });
      assert.equal(updated.status, status, `status "${status}" is a documented value and must be accepted`);
    }
  });

  test('an undocumented status is rejected, not silently stored', requiresKey, async () => {
    const spaceUuid = await scratchSpaceUuid();
    const task = await post('/tasks', { spaceUuid, title: unique('bad-status') });
    const id = uuidOf(task);
    cleanupLater(`/tasks/${id}`);

    const { status } = await patch(`/tasks/${id}`, { status: 'not_a_real_status' }, { raw: true });
    assert.ok(status >= 400 && status < 500, `expected a 4xx for an invalid enum, got ${status}`);
  });

  test('creating without the required fields is a 4xx', requiresKey, async () => {
    const { status } = await post('/tasks', { title: 'missing spaceUuid' }, { raw: true });
    assert.ok(status >= 400 && status < 500, `expected a 4xx, got ${status}`);
  });

  test('GET /tasks filters by space and by status', requiresKey, async () => {
    const spaceUuid = await scratchSpaceUuid();
    const task = await post('/tasks', { spaceUuid, title: unique('filter'), status: 'in_progress' });
    const id = uuidOf(task);
    cleanupLater(`/tasks/${id}`);

    const inProgress = rowsOf(await get('/tasks', { query: { spaceUuid, status: 'in_progress', limit: 100 } }));
    assert.ok(
      inProgress.some((t) => uuidOf(t) === id),
      'a task just set to in_progress appears in the in_progress filter'
    );

    const done = rowsOf(await get('/tasks', { query: { spaceUuid, status: 'done', limit: 100 } }));
    assert.ok(
      !done.some((t) => uuidOf(t) === id),
      'and does not appear under a status it does not have'
    );
  });

  test('POST /tasks/{id}/claim records who is working on it', requiresKey, async () => {
    const spaceUuid = await scratchSpaceUuid();
    const task = await post('/tasks', { spaceUuid, title: unique('claim') });
    const id = uuidOf(task);
    cleanupLater(`/tasks/${id}`);

    const claimed = await post(`/tasks/${id}/claim`, {
      sessionName: 'api-examples',
      hostname: 'example-runner',
      branch: 'main',
      os: 'linux',
    });
    assert.ok(claimed && typeof claimed === 'object', 'claiming returns the claim/task state');
  });
});
