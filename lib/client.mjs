/**
 * A minimal Agent Task API client — no dependencies, just `fetch`.
 *
 * This file is deliberately small enough to read in one sitting and copy into your
 * own codebase. It encodes the three things every caller of this API needs to get
 * right: the base URL, the `Authorization: Bearer amk_…` header, and the error
 * model described in the API's standards charter.
 */

/** The base every operation in the published OpenAPI document hangs off. */
export const DEFAULT_BASE = 'https://app.agent-task.com/api/v1';

/** Where the interactive reference lives, for humans reading a failure message. */
export const DOCS_URL = 'https://app.agent-task.com/api/v1/documentation';

export function baseUrl() {
  return (process.env.AGENT_TASK_API_BASE || DEFAULT_BASE).replace(/\/$/, '');
}

export function apiKey() {
  return (process.env.AGENT_TASK_API_KEY || '').trim();
}

/**
 * Thrown for any non-2xx response. Carries the status and the parsed body so a
 * test can assert on the API's error shape rather than on a string.
 *
 * The message NEVER includes the request headers — an API key in a CI log is a
 * leaked API key.
 */
export class ApiError extends Error {
  constructor(method, path, status, body) {
    const detail = typeof body === 'string' ? body : JSON.stringify(body);
    super(`${method} ${path} → ${status} ${detail}`);
    this.name = 'ApiError';
    this.method = method;
    this.path = path;
    this.status = status;
    this.body = body;
  }
}

async function parse(res) {
  const type = res.headers.get('content-type') || '';
  if (res.status === 204) return null;
  const text = await res.text();
  if (!type.includes('json')) return text;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/**
 * Perform one request.
 *
 * @param {string} method
 * @param {string} path      Path relative to the base, e.g. `/tasks`.
 * @param {object} [options]
 * @param {object} [options.body]    JSON request body.
 * @param {object} [options.query]   Query parameters; undefined/null values are dropped.
 * @param {string} [options.key]     Override the API key (used by the auth tests).
 * @param {boolean} [options.raw]    Return `{ status, body, headers }` instead of throwing on non-2xx.
 */
export async function request(method, path, options = {}) {
  const { body, query, key = apiKey(), raw = false, timeoutMs = 30_000 } = options;

  const url = new URL(`${baseUrl()}${path}`);
  for (const [k, v] of Object.entries(query || {})) {
    if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  }

  const headers = { Accept: 'application/json' };
  // An empty key is sent as NO header at all, so the "missing credentials" test
  // exercises the real anonymous path rather than an empty-bearer edge case.
  if (key) headers.Authorization = `Bearer ${key}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }

  const parsed = await parse(res);
  if (raw) return { status: res.status, body: parsed, headers: res.headers };
  if (!res.ok) throw new ApiError(method, path, res.status, parsed);
  return parsed;
}

export const get = (path, options) => request('GET', path, options);
export const post = (path, body, options) => request('POST', path, { ...options, body });
export const patch = (path, body, options) => request('PATCH', path, { ...options, body });
export const del = (path, options) => request('DELETE', path, options);

/**
 * Walk an offset-paginated collection to exhaustion.
 *
 * Every list endpoint in this API takes `limit` + `offset`. This helper stops when
 * a page comes back shorter than `limit`, and refuses to loop forever if a server
 * ever ignores `offset` — an infinite paginator in a test suite looks like a hang,
 * not like a bug, which is the worst way to find one.
 */
export async function collect(path, { query = {}, limit = 50, maxPages = 50 } = {}) {
  const items = [];
  for (let page = 0; page < maxPages; page += 1) {
    const batch = await get(path, { query: { ...query, limit, offset: page * limit } });
    const rows = Array.isArray(batch) ? batch : (batch?.items ?? batch?.data ?? []);
    items.push(...rows);
    if (rows.length < limit) return items;
  }
  throw new Error(`collect(${path}) hit the ${maxPages}-page ceiling — is \`offset\` being honoured?`);
}

/** Unwrap a list response whether the API returns a bare array or an envelope. */
export function rowsOf(payload) {
  if (Array.isArray(payload)) return payload;
  return payload?.items ?? payload?.data ?? [];
}

/** Read an entity's UUID regardless of which field the endpoint names it. */
export function uuidOf(entity) {
  return entity?.uuid ?? entity?.id ?? entity?.taskUuid ?? null;
}
