#!/usr/bin/env node
// The API drift check (refhub-io/refhub.io#445, fields since refhub-io/.netlify#101). Every request
// the CLI's client sends must match the API's OpenAPI description (GET /api/v1/openapi.json): the
// route exists and isn't deprecated; the body has only fields the route takes, of the right type;
// query params are ones the route declares; path ids match. The API version must be in the range the
// CLI supports (package.json "refhub.api"). Requests come from scripts/api-calls.mjs: every client
// method, called with sample arguments against a fake fetch.
//
//   node scripts/route-drift.mjs          check against the pinned copy, api-openapi.json (CI)
//   node scripts/route-drift.mjs --live   check against the live API (the daily api-drift workflow)
//   node scripts/route-drift.mjs --pin    replace api-openapi.json with the live description
//
// Exit codes: 0 fine, 1 drift (one problem per line on stdout), 2 the description couldn't be loaded.
// REFHUB_OPENAPI_URL overrides the live address (for a local API). Needs a build (dist/), which
// npm ci makes.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormatsModule from 'ajv-formats';

const LIVE_URL = process.env.REFHUB_OPENAPI_URL ?? 'https://refhub-api.netlify.app/api/v1/openapi.json';
const addFormats = addFormatsModule.default ?? addFormatsModule;
const ajvOptions = { strict: false, allErrors: true, allowUnionTypes: true };
const bodyAjv = addFormats(new Ajv2020(ajvOptions));
const paramAjv = addFormats(new Ajv2020({ ...ajvOptions, coerceTypes: true }));

/** A path as compared: no /api/v1 prefix, no query, every parameter (:id, {id}, ${id}) written ":". */
export function normalizePath(path) {
  return path
    .replace(/^\/api\/v1(?=\/)/, '')
    .split('?')[0]
    .split('/')
    .map((part) => (part.startsWith(':') || part.startsWith('${') || /^\{.+\}$/.test(part) ? ':' : part))
    .join('/');
}

/** Whether a version satisfies a ">=x.y.z <N" range (the only form the CLI declares). */
export function satisfies(version, range) {
  const parse = (v) => v.split('.').map(Number);
  const [major, minor, patch] = parse(version);
  const floor = range.match(/>=\s*(\d+\.\d+\.\d+)/)?.[1];
  const ceiling = range.match(/<\s*(\d+)(?!\.)/)?.[1];
  if (floor) {
    const [fM, fm, fp] = parse(floor);
    if (major < fM || (major === fM && (minor < fm || (minor === fm && patch < fp)))) return false;
  }
  if (ceiling && major >= Number(ceiling)) return false;
  return true;
}

/** The schema with every #/components/... $ref replaced by what it points to. */
function resolveRefs(node, doc, seen = new Set()) {
  if (Array.isArray(node)) return node.map((entry) => resolveRefs(entry, doc, seen));
  if (!node || typeof node !== 'object') return node;
  if (typeof node.$ref === 'string' && node.$ref.startsWith('#/')) {
    if (seen.has(node.$ref)) return {};
    const target = node.$ref.slice(2).split('/').reduce((at, key) => at?.[key.replace(/~1/g, '/').replace(/~0/g, '~')], doc);
    return resolveRefs(target ?? {}, doc, new Set([...seen, node.$ref]));
  }
  return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, resolveRefs(value, doc, seen)]));
}

/** "/items/0/title" → "items.0.title". */
const field = (pointer, extra) => [...pointer.split('/').filter(Boolean), ...(extra ? [extra] : [])].join('.');

/** The problems Ajv found, as "part.field message". */
function describeErrors(part, errors) {
  return (errors ?? []).map((error) => {
    if (error.keyword === 'additionalProperties') return `${part}.${field(error.instancePath, error.params.additionalProperty)} is not a field this route takes`;
    if (error.keyword === 'required') return `${part}.${field(error.instancePath, error.params.missingProperty)} is required`;
    return `${[part, field(error.instancePath)].filter(Boolean).join('.')} ${error.message}`;
  });
}

/** Whether a body counts as sent: anything but nothing or an empty object. */
const hasBody = (body) => body !== undefined && body !== null && !(typeof body === 'object' && !Array.isArray(body) && Object.keys(body).length === 0);

/**
 * What's wrong with these requests, against an OpenAPI description. Empty when nothing is.
 * @param {{ name: string; method: string; url: string; body?: unknown }[]} calls
 * @param {any} doc the OpenAPI description
 * @param {string} range the API versions the CLI supports
 */
export function checkCalls(calls, doc, range) {
  const problems = [];
  const version = doc?.info?.version ?? '0.0.0';
  if (!satisfies(version, range)) problems.push(`api version ${version} is outside ${range}`);
  const operations = [];
  for (const [template, item] of Object.entries(doc.paths ?? {})) {
    for (const [method, operation] of Object.entries(item)) {
      const names = [...template.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
      const pattern = new RegExp(`^${template.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\w+\}/g, '([^/]+)')}$`);
      operations.push({ method: method.toUpperCase(), template, pattern, names, operation });
    }
  }
  const seen = new Set();
  for (const call of calls) {
    const url = new URL(call.url);
    const path = url.pathname.replace(/^\/api\/v1(?=\/)/, '');
    const key = `${call.name} ${call.method} ${call.url} ${JSON.stringify(call.body ?? null)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const found = operations.find((op) => op.method === call.method && op.pattern.test(path));
    // Named by the route's template; a route the API doesn't have, by its path with ids written ":".
    const route = `${call.method} ${normalizePath(found ? found.template : path.replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\/|$)/gi, '/:'))}`;
    const where = `${route} (${call.name})`;
    if (!found) { problems.push(`missing: ${where}`); continue; }
    const { operation } = found;
    if (operation.deprecated) {
      const { since, removal, replacement } = operation['x-refhub-deprecation'] ?? {};
      problems.push(`deprecated: ${route} (since ${since}, removal ${removal}${replacement ? `, use ${replacement}` : ''}) (${call.name})`);
    }
    const parameters = resolveRefs(operation.parameters ?? [], doc);
    const values = path.match(found.pattern).slice(1).map(decodeURIComponent);
    found.names.forEach((name, i) => {
      const schema = parameters.find((p) => p.in === 'path' && p.name === name)?.schema;
      if (schema && !paramAjv.validate(schema, values[i])) problems.push(...describeErrors(`path.${name}`, paramAjv.errors).map((p) => `${where}: ${p}`));
    });
    for (const [name, value] of url.searchParams) {
      const declared = parameters.find((p) => p.in === 'query' && p.name === name);
      if (!declared) { problems.push(`${where}: query.${name} is not a parameter of this route`); continue; }
      if (declared.schema && !paramAjv.validate(declared.schema, value)) problems.push(...describeErrors(`query.${name}`, paramAjv.errors).map((p) => `${where}: ${p}`));
    }
    const bodySchema = resolveRefs(operation.requestBody?.content?.['application/json']?.schema, doc);
    if (bodySchema) {
      if (!bodyAjv.validate(bodySchema, call.body ?? {})) problems.push(...describeErrors('body', bodyAjv.errors).map((p) => `${where}: ${p}`));
    } else if (hasBody(call.body)) {
      problems.push(`${where}: sends a body this route doesn't take`);
    }
  }
  return problems;
}

/**
 * Every request the client's methods send, called with the sample arguments, against a fake fetch.
 * @param {new (key: string) => any} Client @param {Record<string, unknown[][]>} calls
 */
export async function recordCalls(Client, calls) {
  const base = 'https://api.refhub.test/api/v1';
  const recorded = [];
  const realFetch = globalThis.fetch;
  const previousBase = process.env.REFHUB_API_BASE_URL;
  process.env.REFHUB_API_BASE_URL = base;
  let current = '';
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    const json = (data) => new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } });
    if (!url.startsWith(base)) return json({ id: 'f1', webViewLink: 'https://drive/f1' }); // Google Drive's own upload URL
    let body;
    if (typeof init.body === 'string') { try { body = JSON.parse(init.body); } catch { body = init.body; } }
    recorded.push({ name: current, method: (init.method ?? 'GET').toUpperCase(), url, body });
    if (url.endsWith('/pdf/content')) return new Response('%PDF-1.4', { status: 200, headers: { 'content-type': 'application/pdf', 'content-length': '8' } });
    if (url.endsWith('/pdf/session')) return json({ data: { upload_url: 'https://upload.drive.test/session' } });
    return json({ data: [], meta: {} });
  };
  try {
    for (const [name, variants] of Object.entries(calls)) {
      current = name;
      for (const args of variants) {
        const client = new Client('rhk_drift_check');
        try { await client[name](...args); } catch { /* answers are fake; only the requests matter */ }
      }
    }
  } finally {
    globalThis.fetch = realFetch;
    if (previousBase === undefined) delete process.env.REFHUB_API_BASE_URL; else process.env.REFHUB_API_BASE_URL = previousBase;
  }
  return recorded;
}

async function fetchLive() {
  const res = await fetch(LIVE_URL, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`${LIVE_URL} answered ${res.status}`);
  const doc = await res.json();
  if (!doc || typeof doc.paths !== 'object' || typeof doc.info?.version !== 'string') throw new Error(`${LIVE_URL} did not answer an OpenAPI description`);
  return doc;
}

async function main(args) {
  const root = new URL('../', import.meta.url);
  const read = (file) => readFileSync(new URL(file, root), 'utf8');
  let doc;
  try {
    doc = args.includes('--live') || args.includes('--pin') ? await fetchLive() : JSON.parse(read('api-openapi.json'));
  } catch (error) {
    console.error(`couldn't load the OpenAPI description: ${error instanceof Error ? error.message : error}`);
    return 2;
  }
  if (args.includes('--pin')) {
    writeFileSync(new URL('api-openapi.json', root), `${JSON.stringify(doc, null, 2)}\n`);
    console.log(`pinned ${Object.keys(doc.paths).length} paths from API ${doc.info.version}`);
    return 0;
  }
  const { RefHubClient } = await import(new URL('dist/client.js', root).href);
  const { CALLS } = await import(new URL('scripts/api-calls.mjs', root).href);
  const range = JSON.parse(read('package.json')).refhub.api;
  const calls = await recordCalls(RefHubClient, CALLS);
  const problems = checkCalls(calls, doc, range);
  for (const problem of problems) console.log(problem);
  if (problems.length === 0) console.error(`ok: all ${calls.length} requests the CLI sends match API ${doc.info.version}'s description`);
  return problems.length ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
