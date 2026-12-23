// The API drift check (refhub-io/refhub.io#445): every route the CLI calls is on the API's route list
// (GET /api/v1/routes), pinned in api-routes.json; scripts/route-drift.mjs --live runs the same check
// daily against the live API.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error: a plain .mjs script, no types
import { checkRoutes, extractClientRoutes, normalizePath, satisfies } from '../scripts/route-drift.mjs';

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
type Entry = { method: string; path: string; auth: string[]; scope: string | null; deprecated: null | { since: string; removal: string; replacement?: string } };
const entry = (method: string, path: string, deprecated: Entry['deprecated'] = null): Entry => ({ method, path, auth: ['api_key'], scope: 'vaults:read', deprecated });
const list = (routes: Entry[], api_version = '3.7.0') => ({ api_version, routes });

describe('extractClientRoutes', () => {
  it('reads req and reqText calls, template or plain paths, across lines', () => {
    const source = `
      return this.req<ApiResponse<Vault[]>>('GET', '/vaults');
      return this.req<ApiResponse<{ a: string; b: string }>>(
        'POST', path\`/inbox/\${itemId}/accept\`, { vault_id: vaultId });
      return this.reqText('GET', path\`/vaults/\${vaultId}/export?format=\${format}\`);
      return this.req<ApiResponse<Item[]>>('GET', path\`/vaults/\${vaultId}/items\${query(qs)}\`);
    `;
    expect(extractClientRoutes(source)).toEqual([
      { method: 'GET', path: '/vaults' },
      { method: 'POST', path: '/inbox/:/accept' },
      { method: 'GET', path: '/vaults/:/export' },
      { method: 'GET', path: '/vaults/:/items' },
    ]);
  });

  it('expands a path part typed as a union of names into one route per name', () => {
    const source = `
  list(kind: 'related' | 'cited-by', paperId: string) {
    return this.req<ApiResponse<Paper[]>>(
      'POST',
      path\`/semantic-scholar/\${kind}\`,
      { paper_id: paperId },
    );
  }`;
    expect(extractClientRoutes(source)).toEqual([
      { method: 'POST', path: '/semantic-scholar/related' },
      { method: 'POST', path: '/semantic-scholar/cited-by' },
    ]);
  });

  it('reads a direct fetch to the API, GET unless it says otherwise', () => {
    const source = "const res = await fetch(`${this.baseUrl}${path`/vaults/${vaultId}/items/${itemId}/pdf/content`}`, {\n headers: {} });";
    expect(extractClientRoutes(source)).toEqual([{ method: 'GET', path: '/vaults/:/items/:/pdf/content' }]);
  });
});

describe('normalizePath', () => {
  it('compares parameters by position, not name, and drops /api/v1 and the query', () => {
    expect(normalizePath('/vaults/:vaultId/items')).toBe(normalizePath('/vaults/:id/items'));
    expect(normalizePath('/api/v1/vaults/:vaultId/changes?since=x')).toBe('/vaults/:/changes');
  });
});

describe('satisfies', () => {
  it('checks a >=x.y.z <N range', () => {
    expect(satisfies('3.7.0', '>=3.7.0 <4')).toBe(true);
    expect(satisfies('3.12.1', '>=3.7.0 <4')).toBe(true);
    expect(satisfies('3.6.9', '>=3.7.0 <4')).toBe(false);
    expect(satisfies('4.0.0', '>=3.7.0 <4')).toBe(false);
  });
});

describe('checkRoutes', () => {
  const used = [{ method: 'GET', path: '/vaults/:' }, { method: 'POST', path: '/vaults/:/items' }];

  it('passes when every used route is listed, ignoring the ones it does not use', () => {
    expect(checkRoutes(used, list([entry('GET', '/vaults/:vaultId'), entry('POST', '/vaults/:vaultId/items'), entry('GET', '/other')]), '>=3.7.0 <4')).toEqual([]);
  });

  it('reports a used route the API no longer has', () => {
    expect(checkRoutes(used, list([entry('GET', '/vaults/:vaultId')]), '>=3.7.0 <4')).toEqual(['missing: POST /vaults/:/items']);
  });

  it('reports a used route marked deprecated, with its removal and replacement', () => {
    const problems = checkRoutes(used, list([entry('GET', '/vaults/:vaultId'), entry('POST', '/vaults/:vaultId/items', { since: '3.8.0', removal: '4.0.0', replacement: 'POST /vaults/:vaultId/papers' })]), '>=3.7.0 <4');
    expect(problems).toEqual(['deprecated: POST /vaults/:/items (since 3.8.0, removal 4.0.0, use POST /vaults/:vaultId/papers)']);
  });

  it('reports an API version outside the declared range', () => {
    expect(checkRoutes([], list([], '4.0.0'), '>=3.7.0 <4')).toEqual(['api_version 4.0.0 is outside >=3.7.0 <4']);
  });
});

describe('the CLI against the pinned route list', () => {
  it('uses only routes the API lists, at a version it supports', () => {
    const pkg = JSON.parse(read('package.json'));
    const used = extractClientRoutes(read('src/client.ts'));
    expect(used.length).toBeGreaterThan(40);
    expect(checkRoutes(used, JSON.parse(read('api-routes.json')), pkg.refhub.api)).toEqual([]);
  });
});
