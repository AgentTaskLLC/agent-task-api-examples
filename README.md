# Agent Task — public API examples

Runnable examples for the [Agent Task](https://agent-task.com) public API, written as an
integration suite. Every path in the published OpenAPI document is exercised here, so each
example is a call you can copy, run, and watch succeed — not a snippet that may have drifted
from the API a year ago.

- **Zero dependencies.** Node's built-in test runner and `fetch`. Nothing to install.
- **Every documented endpoint.** 25 paths, 44 operations, checked by `npm run coverage:spec`.
- **Cleans up after itself.** Everything it creates is prefixed `apitest` and deleted again.

## Quick start

```bash
git clone https://github.com/AgentTaskLLC/agent-task-api-examples.git
cd agent-task-api-examples
cp .env.example .env        # then put your key in it
npm test
```

You need an organization API key — create one in Agent Task under **Admin → Connectors →
API & webhooks**. It starts with `amk_`.

```bash
export AGENT_TASK_API_KEY='amk_…'
npm test
```

Without a key the suite **skips** the live tests rather than failing, so you can clone it and
read a green run before you have credentials. A skipped run proves nothing about the API —
that is exactly why it says so in the output.

## What it covers

| File | Endpoints |
|---|---|
| `tests/auth.test.mjs` | `GET /me`; the 401 contract for missing, malformed and unknown keys; the JSON error shape |
| `tests/directory.test.mjs` | `GET /spaces`, `GET /spaces/{spaceUuid}`, `GET /users`; the `limit`/`offset` pagination contract |
| `tests/task-lifecycle.test.mjs` | `POST/GET/PATCH/DELETE /tasks`, `POST /tasks/{id}/claim`, every documented status, filtering by space and status |
| `tests/task-children.test.mjs` | comments, subtasks, dependencies and assignments — list, create, mutate, delete |
| `tests/organization.test.mjs` | task groups, projects (including `archive` and `conclude`), crews |
| `tests/feature-requests.test.mjs` | `POST/GET/PATCH/DELETE /feature-requests` — the intake endpoint most often called from outside the product |

Roughly half the assertions are about failure: what a 401 looks like, which fields are
required, that an invalid enum is rejected rather than silently stored, that a partial `PATCH`
does not blank the fields it did not mention. Those are the behaviours you build against.

## Authentication

Every request carries your key as a bearer token:

```
Authorization: Bearer amk_…
```

The key acts for your whole organization, and scopes are enforced per endpoint. `GET /me`
introspects the calling key — start there when you are wiring up a new integration.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `AGENT_TASK_API_KEY` | — | Your `amk_…` key. Live tests skip without it. |
| `AGENT_TASK_API_BASE` | `https://app.agent-task.com/api/v1` | The API base, as published in the OpenAPI document. Point it at another environment to run the same suite there. |
| `AGENT_TASK_SPACE_UUID` | first visible space | Where scratch data is created. |
| `AGENT_TASK_OPENAPI_URL` | `<base>/openapi.json` | Spec location for the coverage check. |

## The coverage check

```bash
npm run coverage:spec
```

Reads the live OpenAPI document and fails if any documented path has no example. It needs no
credentials — the spec is public. This is what stops the repo drifting: when a new endpoint
ships, this goes red until an example covers it.

## What it does to your workspace

The suite writes real data through a real API key. It creates tasks, comments, subtasks,
dependencies, assignments, task groups, projects, crews and feature requests — all named with
an `apitest` prefix and a timestamp — and deletes them in an `after` hook that runs even when a
test fails. Cleanup failures are logged, never swallowed.

**Point it at a workspace you do not mind writing to.** Set `AGENT_TASK_SPACE_UUID` to a
scratch space if that matters to you. One test concludes a project it created (`mode: force`),
which is a state change that is not undone by deletion.

## Troubleshooting

**Every call returns 401, including ones you expect to work.** Check the key first — copy it
again, and confirm it has not been revoked. If a bare `curl` of the spec at
`$AGENT_TASK_API_BASE/openapi.json` also fails, the problem is the base URL rather than your
key: that document is public and needs no credentials.

**`This API key can see no spaces`.** The key is valid but has no space to work in. Grant it a
space, or set `AGENT_TASK_SPACE_UUID`.

**A cleanup warning after a failing test.** The suite prints `! cleanup failed for …` and keeps
going. Search your workspace for `apitest` to find anything it left behind.

## Reference

- Interactive API reference: `https://app.agent-task.com/api/v1/documentation`
- OpenAPI document: `https://app.agent-task.com/api/v1/openapi.json`

The same workspace tools are also available over the **Model Context Protocol** at
`POST /v1/public/mcp` (Streamable HTTP, same `amk_…` auth), for AI clients such as Claude.
