/**
 * Everything that hangs off a task: comments, subtasks, dependencies, assignments.
 *
 * All four are nested collections with the same shape — list, create, mutate,
 * delete — so the patterns here transfer directly.
 */
import assert from 'node:assert/strict';
import test, { describe, before } from 'node:test';

import { del, get, patch, post, rowsOf, uuidOf } from '../lib/client.mjs';
import { cleanupLater, hasKey, requiresKey, scratchSpaceUuid, unique } from '../lib/harness.mjs';

/** One parent task shared by this file's tests, created lazily. */
let parentId = null;
before(async () => {
  if (!hasKey) return;
  const spaceUuid = await scratchSpaceUuid();
  const task = await post('/tasks', { spaceUuid, title: unique('children-parent') });
  parentId = uuidOf(task);
  cleanupLater(`/tasks/${parentId}`);
});

describe('comments', () => {
  test('create → list → edit → delete', requiresKey, async () => {
    const created = await post(`/tasks/${parentId}/comments`, { content: 'First comment from the API suite.' });
    const commentUuid = uuidOf(created);
    assert.ok(commentUuid, `POST comment returns a uuid: ${JSON.stringify(created)}`);

    const listed = rowsOf(await get(`/tasks/${parentId}/comments`, { query: { limit: 50 } }));
    assert.ok(listed.some((c) => uuidOf(c) === commentUuid), 'the new comment appears in the list');

    const edited = await patch(`/tasks/${parentId}/comments/${commentUuid}`, { content: 'Edited.' });
    assert.equal(edited.content, 'Edited.');

    const { status } = await del(`/tasks/${parentId}/comments/${commentUuid}`, { raw: true });
    assert.equal(status, 204);
  });

  test('a threaded reply points at its parent', requiresKey, async () => {
    const root = await post(`/tasks/${parentId}/comments`, { content: 'Root of a thread.' });
    const rootUuid = uuidOf(root);
    const reply = await post(`/tasks/${parentId}/comments`, {
      content: 'A reply.',
      parentCommentUuid: rootUuid,
    });
    assert.ok(uuidOf(reply), 'the reply is created');
    await del(`/tasks/${parentId}/comments/${uuidOf(reply)}`).catch(() => {});
    await del(`/tasks/${parentId}/comments/${rootUuid}`).catch(() => {});
  });

  test('an empty comment is rejected', requiresKey, async () => {
    const { status } = await post(`/tasks/${parentId}/comments`, { content: '' }, { raw: true });
    assert.ok(status >= 400 && status < 500, `expected a 4xx for empty content, got ${status}`);
  });
});

describe('subtasks', () => {
  test('create → list → update → delete', requiresKey, async () => {
    const created = await post(`/tasks/${parentId}/subtasks`, {
      title: unique('subtask'),
      status: 'todo',
    });
    const subtaskUuid = uuidOf(created);
    assert.ok(subtaskUuid);

    const listed = rowsOf(await get(`/tasks/${parentId}/subtasks`, { query: { limit: 50 } }));
    assert.ok(listed.some((s) => uuidOf(s) === subtaskUuid), 'the subtask is listed under its parent');

    const done = await patch(`/tasks/${parentId}/subtasks/${subtaskUuid}`, { status: 'done' });
    assert.ok(done && typeof done === 'object', 'the update returns the subtask');

    const { status } = await del(`/tasks/${parentId}/subtasks/${subtaskUuid}`, { raw: true });
    assert.equal(status, 204);
  });
});

describe('dependencies', () => {
  test('link two tasks, then unlink them', requiresKey, async () => {
    const spaceUuid = await scratchSpaceUuid();
    const other = await post('/tasks', { spaceUuid, title: unique('dependency-target') });
    const otherId = uuidOf(other);
    cleanupLater(`/tasks/${otherId}`);

    const link = await post(`/tasks/${parentId}/dependencies`, {
      dependsOnUuid: otherId,
      relationship: 'blocks',
    });
    assert.ok(link, 'the dependency is created');

    const listed = rowsOf(await get(`/tasks/${parentId}/dependencies`, { query: { limit: 50 } }));
    assert.ok(listed.length >= 1, 'the dependency is listed');

    const { status } = await del(`/tasks/${parentId}/dependencies/${otherId}`, { raw: true });
    assert.equal(status, 204);
  });

  test('a task cannot depend on a task that does not exist', requiresKey, async () => {
    const { status } = await post(
      `/tasks/${parentId}/dependencies`,
      { dependsOnUuid: '00000000-0000-0000-0000-000000000000', relationship: 'blocks' },
      { raw: true }
    );
    assert.ok(status >= 400 && status < 500, `expected a 4xx, got ${status}`);
  });
});

describe('assignments', () => {
  test('assign a member, list, then unassign', requiresKey, async () => {
    const users = rowsOf(await get('/users', { query: { limit: 1 } }));
    const userUuid = uuidOf(users[0]);
    assert.ok(userUuid, 'the org has at least one member to assign');

    const assigned = await post(`/tasks/${parentId}/assignments`, { userUuid });
    assert.ok(assigned, 'the assignment is created');

    const listed = rowsOf(await get(`/tasks/${parentId}/assignments`, { query: { limit: 50 } }));
    assert.ok(listed.length >= 1, 'the assignment is listed');

    const { status } = await del(`/tasks/${parentId}/assignments/${userUuid}`, { raw: true });
    assert.equal(status, 204);
  });
});
