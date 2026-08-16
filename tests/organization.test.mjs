/**
 * The organizing layer: task groups, projects (including archive and conclude),
 * and crews.
 *
 * These are the endpoints you use to put structure around tasks rather than to
 * move a single one along.
 */
import assert from 'node:assert/strict';
import test, { describe } from 'node:test';

import { del, get, patch, post, rowsOf, uuidOf } from '../lib/client.mjs';
import { cleanupLater, requiresKey, scratchSpaceUuid, unique } from '../lib/harness.mjs';

describe('task groups', () => {
  test('create → list → rename → delete', requiresKey, async () => {
    const spaceUuid = await scratchSpaceUuid();
    const created = await post('/task-groups', { spaceUuid, name: unique('group') });
    const groupUuid = uuidOf(created);
    assert.ok(groupUuid);

    const listed = rowsOf(await get('/task-groups', { query: { spaceUuid, limit: 100 } }));
    assert.ok(listed.some((g) => uuidOf(g) === groupUuid), 'the group is listed in its space');

    const renamed = await patch(`/task-groups/${groupUuid}`, { name: `${created.name} (renamed)` });
    assert.match(renamed.name, /renamed/);

    const { status } = await del(`/task-groups/${groupUuid}`, { raw: true });
    assert.equal(status, 204);
  });

  test('a task can be filed into a group at creation', requiresKey, async () => {
    const spaceUuid = await scratchSpaceUuid();
    const group = await post('/task-groups', { spaceUuid, name: unique('group-for-task') });
    const groupUuid = uuidOf(group);

    const task = await post('/tasks', { spaceUuid, title: unique('grouped'), groupUuid });
    const taskId = uuidOf(task);
    cleanupLater(`/tasks/${taskId}`);

    const fetched = await get(`/tasks/${taskId}`);
    assert.ok(fetched, 'the grouped task reads back');

    await del(`/tasks/${taskId}`).catch(() => {});
    await del(`/task-groups/${groupUuid}`).catch(() => {});
  });
});

describe('projects', () => {
  test('create → read → update → archive', requiresKey, async () => {
    const spaceUuid = await scratchSpaceUuid();
    const created = await post('/projects', {
      spaceUuid,
      name: unique('project'),
      description: 'Created by the public API example suite.',
      status: 'planned',
      priority: 'medium',
      health: 'on_track',
      projectType: 'initiative',
    });
    const projectUuid = uuidOf(created);
    assert.ok(projectUuid);

    const fetched = await get(`/projects/${projectUuid}`);
    assert.equal(uuidOf(fetched), projectUuid);

    const updated = await patch(`/projects/${projectUuid}`, { status: 'active', health: 'at_risk' });
    assert.equal(updated.status, 'active');
    assert.equal(updated.health, 'at_risk');

    const archived = await post(`/projects/${projectUuid}/archive`, undefined);
    assert.ok(archived, 'archiving returns the archived project');

    // An archived project is hidden from the default list and revealed by the flag.
    const visible = rowsOf(await get('/projects', { query: { spaceUuid, limit: 100 } }));
    assert.ok(
      !visible.some((p) => uuidOf(p) === projectUuid),
      'an archived project is excluded from the default listing'
    );
    const withArchived = rowsOf(
      await get('/projects', { query: { spaceUuid, includeArchived: true, limit: 100 } })
    );
    assert.ok(
      withArchived.some((p) => uuidOf(p) === projectUuid),
      'includeArchived=true reveals it again'
    );
  });

  test('conclude closes a project and decides what happens to its tasks', requiresKey, async () => {
    const spaceUuid = await scratchSpaceUuid();
    const project = await post('/projects', { spaceUuid, name: unique('project-conclude'), status: 'active' });
    const projectUuid = uuidOf(project);

    const task = await post('/tasks', { spaceUuid, title: unique('project-task'), projectUuid });
    cleanupLater(`/tasks/${uuidOf(task)}`);

    // `force` concludes immediately; `follow_up` rolls unfinished work into a new
    // project instead. Both are documented in the spec's enum.
    const concluded = await post(`/projects/${projectUuid}/conclude`, {
      mode: 'force',
      archiveLinkedTasks: false,
    });
    assert.ok(concluded, 'conclude returns the concluded project');
  });

  test('an unknown project uuid is a 404', requiresKey, async () => {
    const { status } = await get('/projects/00000000-0000-0000-0000-000000000000', { raw: true });
    assert.equal(status, 404);
  });
});

describe('crews', () => {
  test('create → read → update → delete', requiresKey, async () => {
    const spaceUuid = await scratchSpaceUuid();
    const created = await post('/crews', {
      spaceUuid,
      name: unique('crew'),
      instructionsMarkdown: '# Instructions\nReview API examples.',
      deliverablesMarkdown: '- A short verdict',
      involvementTrigger: 'on_request',
      executionMode: 'advise',
      visibility: 'private',
    });
    const crewUuid = uuidOf(created);
    assert.ok(crewUuid, `POST /crews returns a uuid: ${JSON.stringify(created)}`);

    const fetched = await get(`/crews/${crewUuid}`);
    assert.equal(uuidOf(fetched), crewUuid);

    const listed = rowsOf(await get('/crews', { query: { spaceUuid, limit: 100 } }));
    assert.ok(listed.some((c) => uuidOf(c) === crewUuid), 'the crew is listed in its space');

    const updated = await patch(`/crews/${crewUuid}`, { executionMode: 'execute' });
    assert.equal(updated.executionMode, 'execute');

    const { status } = await del(`/crews/${crewUuid}`, { raw: true });
    assert.equal(status, 204);
  });

  test('a crew without its required markdown is rejected', requiresKey, async () => {
    const spaceUuid = await scratchSpaceUuid();
    const { status } = await post('/crews', { spaceUuid, name: unique('crew-invalid') }, { raw: true });
    assert.ok(status >= 400 && status < 500, `expected a 4xx, got ${status}`);
  });
});
