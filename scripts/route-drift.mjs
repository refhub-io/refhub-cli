#!/usr/bin/env node
// The API drift check (refhub-io/refhub.io#445). Every route the CLI calls (src/client.ts) must be on
// the API's route list (GET /api/v1/routes), not deprecated, at an API version the CLI supports
// (package.json "refhub.api"). Routes the CLI doesn't call are ignored.
//
//   node scripts/route-drift.mjs          check against the pinned copy, api-routes.json (CI)
//   node scripts/route-drift.mjs --live   check against the live API (the daily api-drift workflow)
//   node scripts/route-drift.mjs --pin    replace api-routes.json with the live list
//
// Exit codes: 0 fine, 1 drift (one problem per line on stdout), 2 the list couldn't be loaded.
// REFHUB_ROUTES_URL overrides the live address (for a local API).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const LIVE_URL = process.env.REFHUB_ROUTES_URL ?? 'https://refhub-api.netlify.app/api/v1/routes';
const METHOD = '(GET|POST|PATCH|PUT|DELETE)';

/** A path as compared: no /api/v1 prefix, no query, every parameter written ":". */
export function normalizePath(path) {
  return path
    .replace(/^\/api\/v1(?=\/)/, '')
    .split('?')[0]
    .split('/')
    .map((part) => (part.startsWith(':') || part.startsWith('${') ? ':' : part))
    .join('/');
}

/**
 * The paths a template literal stands for: ${query(…)} dropped, a ${name} whose method parameter is
 * typed as a union of string literals (`kind: 'a' | 'b'`) expanded to each, any other ${…} a parameter.
 */
function templatePaths(raw, params) {
  let paths = [raw.replace(/\$\{query\([^}]*\)\}/g, '')];
  for (const [, name] of raw.matchAll(/\$\{(\w+)\}/g)) {
    const union = params.match(new RegExp(String.raw`\b${name}\??\s*:\s*((?:'[^']*'\s*\|?\s*)+)`));
    if (!union) continue;
    const names = [...union[1].matchAll(/'([^']*)'/g)].map((m) => m[1]);
    paths = paths.flatMap((path) => names.map((value) => path.replace(`\${${name}}`, value)));
  }
  return paths.map((path) => normalizePath(path.replace(/\$\{[^}]*\}/g, '${}')));
}

/** The parameter list of the method a call sits in: the last `name(…) {` signature before it. */
function enclosingParams(source, index) {
  const before = source.slice(0, index);
  const signatures = [...before.matchAll(/\n\s*(?:async\s+)?\w+\s*\(([^)]*)\)\s*(?::[^{]*)?\{/g)];
  return signatures.at(-1)?.[1] ?? '';
}

/** Every API call in the client's source: this.req / this.reqText calls, and direct fetches to the API. */
export function extractClientRoutes(source) {
  const routes = [];
  const call = new RegExp(String.raw`^[\s\S]*?\(\s*'${METHOD}'\s*,\s*(?:path)?(\`[^\`]*\`|'[^']*')`);
  for (const match of source.matchAll(/this\.req(?:Text)?\b/g)) {
    const found = source.slice(match.index).match(call);
    if (!found) continue;
    for (const path of templatePaths(found[2].slice(1, -1), enclosingParams(source, match.index))) routes.push({ method: found[1], path });
  }
  const direct = /fetch\(`\$\{this\.baseUrl\}\$\{path`([^`]*)`\}`\s*,\s*\{([\s\S]*?)\}\s*\)/g;
  for (const match of source.matchAll(direct)) {
    const method = match[2].match(new RegExp(String.raw`method:\s*'${METHOD}'`))?.[1] ?? 'GET';
    for (const path of templatePaths(match[1], enclosingParams(source, match.index))) routes.push({ method, path });
  }
  return routes;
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

/** What's wrong with the routes this client uses, against a route list. Empty when nothing is. */
export function checkRoutes(used, list, range) {
  const problems = [];
  if (!satisfies(list.api_version ?? '0.0.0', range)) problems.push(`api_version ${list.api_version} is outside ${range}`);
  const byKey = new Map(list.routes.map((route) => [`${route.method} ${normalizePath(route.path)}`, route]));
  const seen = new Set();
  for (const { method, path } of used) {
    const key = `${method} ${path}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const route = byKey.get(key);
    if (!route) problems.push(`missing: ${key}`);
    else if (route.deprecated) {
      const { since, removal, replacement } = route.deprecated;
      problems.push(`deprecated: ${key} (since ${since}, removal ${removal}${replacement ? `, use ${replacement}` : ''})`);
    }
  }
  return problems;
}

async function fetchLive() {
  const res = await fetch(LIVE_URL, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`${LIVE_URL} answered ${res.status}`);
  const list = await res.json();
  if (!list || !Array.isArray(list.routes) || typeof list.api_version !== 'string') throw new Error(`${LIVE_URL} did not answer a route list`);
  return list;
}

async function main(args) {
  const root = new URL('../', import.meta.url);
  const read = (file) => readFileSync(new URL(file, root), 'utf8');
  let list;
  try {
    list = args.includes('--live') || args.includes('--pin') ? await fetchLive() : JSON.parse(read('api-routes.json'));
  } catch (error) {
    console.error(`couldn't load the route list: ${error instanceof Error ? error.message : error}`);
    return 2;
  }
  if (args.includes('--pin')) {
    writeFileSync(new URL('api-routes.json', root), `${JSON.stringify(list, null, 2)}\n`);
    console.log(`pinned ${list.routes.length} routes from API ${list.api_version}`);
    return 0;
  }
  const range = JSON.parse(read('package.json')).refhub.api;
  const problems = checkRoutes(extractClientRoutes(read('src/client.ts')), list, range);
  for (const problem of problems) console.log(problem);
  if (problems.length === 0) console.error(`ok: every route the CLI uses is on API ${list.api_version}'s list`);
  return problems.length ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
