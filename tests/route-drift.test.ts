// The API drift check reads the API's OpenAPI description (refhub-io/.netlify#101): every request the
// CLI's client sends — route, body fields, query params, path ids — must match it.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { RefHubClient } from '../src/client.js';
import { CALLS } from '../scripts/api-calls.mjs';
import { checkCalls, normalizePath, recordCalls, satisfies } from '../scripts/route-drift.mjs';

const pinned = JSON.parse(readFileSync(new URL('../api-openapi.json', import.meta.url), 'utf8'));
const RANGE = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).refhub.api;
const V = '11111111-1111-4111-8111-111111111111';

/** A one-route OpenAPI document. */
function doc(path: string, method: string, operation: Record<string, unknown>, version = '3.20.1') {
  return { openapi: '3.1.0', info: { version }, paths: { [path]: { [method]: operation } }, components: { schemas: {} } };
}
const tagCreate = {
  parameters: [{ name: 'vaultId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
  requestBody: { content: { 'application/json': { schema: { type: 'object', properties: { name: { type: 'string' }, color: { type: ['string', 'null'] } }, required: ['name'], additionalProperties: false } } } },
};
const call = (method: string, path: string, body?: unknown) => ({ name: 'test', method, url: `https://api.example/api/v1${path}`, body });

describe('normalizePath and satisfies', () => {
  it('compare parameters by position and check a >=x.y.z <N range', () => {
    expect(normalizePath('/api/v1/vaults/{vaultId}/tags/:tagId?x=1')).toBe('/vaults/:/tags/:');
    expect(satisfies('3.20.1', '>=3.7.0 <4')).toBe(true);
    expect(satisfies('4.0.0', '>=3.7.0 <4')).toBe(false);
  });
});

describe('checkCalls', () => {
  it('passes a request that matches its route', () => {
    expect(checkCalls([call('POST', `/vaults/${V}/tags`, { name: 'x', color: null })], doc('/vaults/{vaultId}/tags', 'post', tagCreate), RANGE)).toEqual([]);
  });
  it('reports a route the API no longer has', () => {
    expect(checkCalls([call('DELETE', `/vaults/${V}/tags`)], doc('/vaults/{vaultId}/tags', 'post', tagCreate), RANGE)).toEqual([`missing: DELETE /vaults/:/tags (test)`]);
  });
  it('reports a deprecated route, with its removal and replacement', () => {
    const op = { ...tagCreate, deprecated: true, 'x-refhub-deprecation': { since: '3.1.0', removal: '4.0.0', replacement: 'POST /tags' } };
    expect(checkCalls([call('POST', `/vaults/${V}/tags`, { name: 'x' })], doc('/vaults/{vaultId}/tags', 'post', op), RANGE)[0]).toBe('deprecated: POST /vaults/:/tags (since 3.1.0, removal 4.0.0, use POST /tags) (test)');
  });
  it('reports a body field the route does not take, and a wrong type', () => {
    const problems = checkCalls([call('POST', `/vaults/${V}/tags`, { name: 5, colour: 'red' })], doc('/vaults/{vaultId}/tags', 'post', tagCreate), RANGE);
    expect(problems).toEqual(expect.arrayContaining([expect.stringMatching(/POST \/vaults\/:\/tags \(test\): body\.colour is not a field this route takes/), expect.stringMatching(/body\.name must be string/)]));
  });
  it('reports a query param the route does not declare, and a bad value', () => {
    const list = { parameters: [{ name: 'vaultId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'per_page', in: 'query', schema: { type: 'integer', minimum: 1 } }] };
    const problems = checkCalls([call('GET', `/vaults/${V}/items?limit=5&per_page=abc`)], doc('/vaults/{vaultId}/items', 'get', list), RANGE);
    expect(problems).toEqual(expect.arrayContaining([expect.stringMatching(/query\.limit is not a parameter of this route/), expect.stringMatching(/query\.per_page must be integer/)]));
  });
  it('reports a path id that does not match', () => {
    expect(checkCalls([call('POST', '/vaults/not-a-uuid/tags', { name: 'x' })], doc('/vaults/{vaultId}/tags', 'post', tagCreate), RANGE)[0]).toMatch(/path\.vaultId must match format "uuid"/);
  });
  it('reports an API version outside the declared range', () => {
    expect(checkCalls([], doc('/x', 'get', {}, '4.0.0'), RANGE)).toEqual([`api version 4.0.0 is outside ${RANGE}`]);
  });
});

describe('the sample calls', () => {
  it('cover every method of the client', () => {
    const methods = Object.getOwnPropertyNames(RefHubClient.prototype).filter((name) => !['constructor', 'req', 'reqText'].includes(name));
    expect(methods.filter((name) => !(name in CALLS))).toEqual([]);
  });
});

describe('the CLI against the pinned OpenAPI description', () => {
  it('sends only requests the API takes, at a version it supports', async () => {
    const calls = await recordCalls(RefHubClient, CALLS);
    expect(calls.length).toBeGreaterThan(55);
    expect(checkCalls(calls, pinned, RANGE)).toEqual([]);
  });
});
