import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RefHubClient } from '../src/client.js';
import { handleDiscoverAdd, handleDiscoverList, handleDiscoverLookup, handleDiscoverSearch, paperToItem } from '../src/commands/discover.js';

function mockFetch(body: unknown) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true, status: 200,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
  }));
}
// The request the handler sent: its path below /api/v1, method and JSON body.
function sent(i = 0) {
  const [url, init] = vi.mocked(fetch).mock.calls[i] as [string, RequestInit];
  return { path: String(url).replace(/^.*\/api\/v1/, ''), method: init.method, body: init.body ? JSON.parse(String(init.body)) : undefined };
}

describe('paperToItem', () => {
  it('maps a Semantic Scholar paper to a vault item', () => {
    expect(paperToItem({
      paper_id: 'p1', title: 'Attention Is All You Need', year: 2017, venue: 'NeurIPS', url: 'https://s2/p1', abstract: 'A.',
      open_access_pdf_url: 'https://pdf', external_ids: { DOI: '10.1/x' },
      authors: [{ name: 'Ashish Vaswani' }, { name: null }, { name: 'Noam Shazeer' }],
    } as never)).toEqual({
      title: 'Attention Is All You Need', authors: ['Ashish Vaswani', 'Noam Shazeer'], year: 2017, journal: 'NeurIPS',
      doi: '10.1/x', url: 'https://s2/p1', abstract: 'A.', pdf_url: 'https://pdf', publication_type: 'article',
    });
  });

  it('reads a lowercase doi, and names an untitled paper', () => {
    const item = paperToItem({ paper_id: 'p2', external_ids: { doi: '10.2/y' } } as never);
    expect(item).toMatchObject({ title: 'Untitled Semantic Scholar paper', doi: '10.2/y', authors: [] });
  });
});

describe('discover commands', () => {
  let client: RefHubClient;
  beforeEach(() => {
    client = new RefHubClient('rhk_test');
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('search sends the query and the limit', async () => {
    mockFetch({ data: [] });
    await handleDiscoverSearch(client, 'graph neural networks', 5, false);
    expect(sent()).toEqual({ path: '/semantic-scholar/search', method: 'POST', body: { query: 'graph neural networks', limit: 5 } });
  });

  it('lookup sends the DOI', async () => {
    mockFetch({ data: { paper_id: 'p1' } });
    await handleDiscoverLookup(client, { doi: '10.1/x' }, false);
    expect(sent()).toEqual({ path: '/semantic-scholar/lookup', method: 'POST', body: { doi: '10.1/x' } });
  });

  it('list commands post the paper to their route, aliases included', async () => {
    mockFetch({ data: [] });
    for (const kind of ['recommendations', 'related', 'references', 'citations', 'cited-by'] as const) {
      await handleDiscoverList(client, kind, 'DOI:10.1/x', 3, false);
    }
    expect(vi.mocked(fetch).mock.calls.map((_, i) => sent(i).path)).toEqual([
      '/semantic-scholar/recommendations', '/semantic-scholar/related', '/semantic-scholar/references', '/semantic-scholar/citations', '/semantic-scholar/cited-by',
    ]);
    expect(sent(0).body).toEqual({ paper_id: 'DOI:10.1/x', limit: 3 });
  });

  it('add upserts the file\'s papers as items, with the idempotency key', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'discover-'));
    const file = join(dir, 'papers.json');
    writeFileSync(file, JSON.stringify([{ paper_id: 'p1', title: 'One', external_ids: { DOI: '10.1/x' } }, { paper_id: 'p2', title: 'Two' }]));
    mockFetch({ data: { created: [], updated: [], errors: [] } });
    await handleDiscoverAdd(client, 'v1', file, 'key-1', false);
    const req = sent();
    expect(req.path).toBe('/vaults/v1/items/upsert');
    expect(req.body.idempotency_key).toBe('key-1');
    expect(req.body.items.map((i: { title: string; doi?: string }) => [i.title, i.doi])).toEqual([['One', '10.1/x'], ['Two', undefined]]);
  });

  it('add refuses a file that isn\'t an array, before any request', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'discover-'));
    const file = join(dir, 'not-array.json');
    writeFileSync(file, '{"paper_id":"p1"}');
    mockFetch({});
    await expect(handleDiscoverAdd(client, 'v1', file, undefined, false)).rejects.toMatchObject({ name: 'UsageError', code: 'invalid_file' });
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });
});
