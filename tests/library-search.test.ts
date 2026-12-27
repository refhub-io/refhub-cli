// `items search` without --vault searches all the papers the key can read: GET /api/v1/search
// (API 3.21.0, refhub-io/.netlify#140), paged by cursor, each paper listing the vaults it is in.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Command } from 'commander';
import { RefHubClient } from '../src/client.js';
import { handleItemSearch, registerItems } from '../src/commands/items.js';

function mockFetch(body: unknown) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true, status: 200,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
  }));
}
const requestUrl = () => new URL((vi.mocked(fetch).mock.calls[0] as [string, RequestInit])[0]);

describe('items search across all papers', () => {
  let client: RefHubClient;
  let stdoutSpy: ReturnType<typeof vi.spyOn>;
  let stderrSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    client = new RefHubClient('rhk_test');
    stdoutSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('searchLibrary sends GET /search with the filters, per_page and cursor', async () => {
    mockFetch({ data: [], meta: {} });
    await client.searchLibrary({ q: 'attention', author: 'smith', year: 2020, doi: '10.1/x', tag_id: 't1', limit: 10, cursor: 'abc' });
    const url = requestUrl();
    expect(url.pathname).toMatch(/\/api\/v1\/search$/);
    expect(Object.fromEntries(url.searchParams)).toEqual({ q: 'attention', author: 'smith', year: '2020', doi: '10.1/x', tag: 't1', per_page: '10', cursor: 'abc' });
  });

  it('without a vault, items search uses the all-papers search', async () => {
    mockFetch({ data: [], meta: { next_cursor: null } });
    await handleItemSearch(client, undefined, { q: 'graph', cursor: 'c1' }, false);
    const url = requestUrl();
    expect(url.pathname).toMatch(/\/api\/v1\/search$/);
    expect(url.searchParams.get('cursor')).toBe('c1');
  });

  it('with a vault, items search still uses the vault search', async () => {
    mockFetch({ data: [] });
    await handleItemSearch(client, 'v1', { q: 'graph' }, false);
    expect(requestUrl().pathname).toMatch(/\/vaults\/v1\/search$/);
  });

  it('refuses --cursor with --vault, and --page without it', async () => {
    mockFetch({ data: [] });
    await expect(handleItemSearch(client, 'v1', { cursor: 'c1' }, false)).rejects.toMatchObject({ name: 'UsageError', code: 'invalid_options' });
    await expect(handleItemSearch(client, undefined, { page: 2 }, false)).rejects.toMatchObject({ name: 'UsageError', code: 'invalid_options' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('the table names each paper\'s vaults and says how to get the next page', async () => {
    mockFetch({
      data: [{ id: 'p1', title: 'A paper', year: 2020, doi: null, vaults: [{ id: 'v1', name: 'reading' }, { id: 'v2', name: 'thesis' }] }],
      meta: { total: 30, next_cursor: 'next1' },
    });
    await handleItemSearch(client, undefined, { q: 'paper' }, true);
    const table = String(stdoutSpy.mock.calls[0]?.[0]);
    expect(table).toContain('reading, thesis');
    expect(String(stderrSpy.mock.calls[0]?.[0])).toContain('--cursor next1');
  });

  it('JSON output is the API answer, meta and all', async () => {
    const body = { data: [], meta: { total: 0, next_cursor: null, scope: { vaults: 'all' } } };
    mockFetch(body);
    await handleItemSearch(client, undefined, {}, false);
    expect(JSON.parse(String(stdoutSpy.mock.calls[0]?.[0]))).toEqual(body);
  });

  it('--help: --vault is optional, --cursor exists, and --q no longer claims best first', () => {
    const program = new Command();
    registerItems(program);
    const search = program.commands.find((c) => c.name() === 'items')!.commands.find((c) => c.name() === 'search')!;
    const vault = search.options.find((o) => o.long === '--vault')!;
    expect(vault.mandatory).toBe(false);
    expect(search.options.some((o) => o.long === '--cursor')).toBe(true);
    expect(search.options.find((o) => o.long === '--q')!.description).not.toMatch(/best first/);
  });
});
