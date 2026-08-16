#!/usr/bin/env node
/**
 * Coverage check: does this suite actually exercise every operation the published
 * OpenAPI document declares?
 *
 * This is the check that keeps the repo honest as the API grows. A new endpoint
 * ships, the spec gains a path, and this script fails until an example covers it —
 * so "we have examples for the API" cannot quietly drift into "we have examples
 * for the API as it was a year ago".
 *
 * It needs NO credentials: the spec is public.
 *
 *   node scripts/spec-coverage.mjs
 *   AGENT_TASK_OPENAPI_URL=… node scripts/spec-coverage.mjs
 */
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TESTS_DIR = path.join(HERE, '..', 'tests');
const BASE = (process.env.AGENT_TASK_API_BASE || 'https://app.agent-task.com/api/v1').replace(/\/$/, '');
const SPEC_URL = process.env.AGENT_TASK_OPENAPI_URL || `${BASE}/openapi.json`;

/** `/api/v1/tasks/{id}/comments` → `/tasks/{}/comments` */
function normalizeSpecPath(p) {
  return p.replace(/^\/api\/v1/, '').replace(/\{[^}]+\}/g, '{}') || '/';
}

/**
 * `` `/tasks/${id}/comments` `` → `/tasks/{}/comments`
 *
 * A literal uuid counts as a parameter too: the negative tests deliberately pass a
 * hardcoded all-zero uuid to assert a 404, and that is still coverage of the
 * parameterised path, not a call to some undeclared endpoint.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function normalizeCodePath(p) {
  return p
    .replace(/\$\{[^}]*\}/g, '{}')
    .replace(/\{[^}]+\}/g, '{}')
    .split('/')
    .map((seg) => (UUID.test(seg) ? '{}' : seg))
    .join('/');
}

const CALL = /\b(get|post|patch|del|request)\s*\(\s*(?:'([^']+)'|"([^"]+)"|`([^`]+)`|'(?:GET|POST|PATCH|DELETE)'\s*,\s*(?:'([^']+)'|"([^"]+)"|`([^`]+)`))/g;

async function pathsUsedInTests() {
  const used = new Set();
  const files = (await readdir(TESTS_DIR)).filter((f) => f.endsWith('.mjs'));
  for (const file of files) {
    const src = await readFile(path.join(TESTS_DIR, file), 'utf8');
    for (const m of src.matchAll(CALL)) {
      const raw = m[2] || m[3] || m[4] || m[5] || m[6] || m[7];
      if (!raw || !raw.startsWith('/')) continue;
      used.add(normalizeCodePath(raw.split('?')[0]));
    }
  }
  return used;
}

const res = await fetch(SPEC_URL, { headers: { Accept: 'application/json' } });
if (!res.ok) {
  console.error(`✖ could not read the OpenAPI document: ${SPEC_URL} → ${res.status}`);
  console.error('  The spec is public; a 401 here means the published base is not serving it.');
  process.exit(2);
}
const spec = await res.json();

const declared = new Map(); // normalized path → methods
for (const [p, item] of Object.entries(spec.paths || {})) {
  declared.set(
    normalizeSpecPath(p),
    Object.keys(item).filter((k) => ['get', 'post', 'patch', 'put', 'delete'].includes(k))
  );
}

const used = await pathsUsedInTests();
const missing = [...declared.keys()].filter((p) => !used.has(p));
const unknown = [...used].filter((p) => !declared.has(p));

const operations = [...declared.values()].reduce((n, m) => n + m.length, 0);
console.log(`spec     : ${SPEC_URL}`);
console.log(`declared : ${declared.size} paths / ${operations} operations`);
console.log(`exercised: ${declared.size - missing.length} paths`);

if (unknown.length) {
  console.log('\nPaths used by tests that the spec does not declare (typo, or an undocumented endpoint):');
  for (const p of unknown.sort()) console.log(`  ? ${p}`);
}

if (missing.length) {
  console.error('\n✖ documented paths with no example:');
  for (const p of missing.sort()) console.error(`  - ${p}  [${declared.get(p).join(', ')}]`);
  process.exit(1);
}

console.log('\n✓ every documented path is exercised by at least one example');
