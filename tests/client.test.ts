// tests/client.test.ts
import { describe, it, expect, vi, afterEach } from 'vitest';
import { RefHubClient, RefHubError, UsageError, action, resolveClient, run } from '../src/client.js';

function mockFetch(body: unknown, ok = true, status = 200) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok,
    status,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)),
  }));
}

describe('RefHubClient', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('attaches Authorization header to requests', async () => {
    mockFetch({ data: [] });
    const client = new RefHubClient('rhk_test_key');
    await client.listVaults();
    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      'https://refhub-api.netlify.app/api/v1/vaults',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer rhk_test_key' }),
      })
    );
  });

  it('throws RefHubError on non-ok response', async () => {
    mockFetch(
      { error: { code: 'missing_scope', message: 'No scope', request_id: 'req_1' } },
      false,
      403
    );
    const client = new RefHubClient('rhk_test_key');
    await expect(client.listVaults()).rejects.toThrow(RefHubError);
  });

  it('RefHubError has code, message, request_id, status', async () => {
    mockFetch(
      { error: { code: 'item_not_found', message: 'Not found', request_id: 'req_2' } },
      false,
      404
    );
    const client = new RefHubClient('rhk_test_key');
    let err: RefHubError | undefined;
    try { await client.listVaults(); } catch (e) { err = e as RefHubError; }
    expect(err?.code).toBe('item_not_found');
    expect(err?.status).toBe(404);
    expect(err?.request_id).toBe('req_2');
  });

  it('RefHubError includes retry_after_seconds on 429', async () => {
    mockFetch(
      { error: { code: 'rate_limit_exceeded', message: 'slow down', request_id: 'req_3' }, retry_after_seconds: 5 },
      false,
      429
    );
    const client = new RefHubClient('rhk_test_key');
    let err: RefHubError | undefined;
    try { await client.listVaults(); } catch (e) { err = e as RefHubError; }
    expect(err?.retry_after_seconds).toBe(5);
  });
});

describe('resolveClient', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps retry_after_seconds on a rate-limited export too', async () => {
    mockFetch({ error: { code: 'rate_limited', message: 'Slow down', details: { retry_after_seconds: 7 } }, meta: { request_id: 'req-9' } }, false, 429);
    const client = new RefHubClient('rhk_test_key');
    await expect(client.exportVault('v1', 'bibtex')).rejects.toMatchObject({
      status: 429, code: 'rate_limited', message: 'Slow down', request_id: 'req-9', retry_after_seconds: 7,
    });
  });

  it('encodes ids in every path, so an id can\'t change the route', async () => {
    mockFetch({ data: {} });
    const client = new RefHubClient('rhk_test_key');
    await client.getVault('a/b?c');
    await client.getItem('v 1', 'i#1');
    await client.exportVault('x/y', 'json');
    const urls = vi.mocked(fetch).mock.calls.map(([u]) => String(u).replace(/^.*\/api\/v1/, ''));
    expect(urls).toEqual(['/vaults/a%2Fb%3Fc', '/vaults/v%201/items/i%231', '/vaults/x%2Fy/export?format=json']);
  });

  it('returns a client when --api-key is passed', () => {
    const client = resolveClient('rhk_explicit');
    expect(client).toBeInstanceOf(RefHubClient);
  });

  it('returns a client when REFHUB_API_KEY is set', () => {
    process.env['REFHUB_API_KEY'] = 'rhk_from_env';
    const client = resolveClient(undefined);
    expect(client).toBeInstanceOf(RefHubClient);
    delete process.env['REFHUB_API_KEY'];
  });

  it('exits with code 3 when no key is available', () => {
    delete process.env['REFHUB_API_KEY'];
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => { throw new Error('exit'); });
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    expect(() => resolveClient(undefined)).toThrow('exit');
    expect(exitSpy).toHaveBeenCalledWith(3);
    vi.restoreAllMocks();
  });
});

describe('RefHubClient API-key agent routes', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('uses namespaced Semantic Scholar DOI metadata route with API key', async () => {
    mockFetch({ data: null });
    const client = new RefHubClient('rhk_test_key');
    await client.doiMetadata('10.1/x');
    const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/semantic-scholar/doi-metadata');
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer rhk_test_key');
  });

  it('pages the inbox with per_page, like every other list (refhub-io/.netlify#47)', async () => {
    mockFetch({ data: [] });
    const client = new RefHubClient('rhk_test_key');
    await client.listInbox({ page: 2, limit: 30 });
    const parsed = new URL((vi.mocked(fetch).mock.calls[0] as [string, RequestInit])[0]);
    expect(parsed.searchParams.get('per_page')).toBe('30');
    expect(parsed.searchParams.get('page')).toBe('2');
    expect(parsed.searchParams.has('limit')).toBe(false);
  });

  it('uses per_page and tag query names for search/list contracts', async () => {
    mockFetch({ data: [] });
    const client = new RefHubClient('rhk_test_key');
    await client.searchItems('vault-1', { tag_id: 'tag-1', limit: 10, doi: '10.1/x' });
    const [url] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    const parsed = new URL(url);
    expect(parsed.searchParams.get('tag')).toBe('tag-1');
    expect(parsed.searchParams.get('per_page')).toBe('10');
    expect(parsed.searchParams.get('doi')).toBe('10.1/x');
  });

  it('always uses the resumable Drive upload flow for item PDFs, regardless of size', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ data: { upload_url: 'https://drive.example/upload-session', file_name: 'Small.pdf' } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ id: 'drive-file-1', webViewLink: 'https://drive.example/view' }),
        text: () => Promise.resolve(''),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ data: { stored: true, provider: 'google_drive', fileId: 'drive-file-1' } }),
      });
    vi.stubGlobal('fetch', fetchMock);
    const client = new RefHubClient('rhk_test_key');
    const pdf = Buffer.from('%PDF-small');

    await client.uploadItemPdf('vault-1', 'item-1', pdf);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    const [sessionUrl, sessionInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(sessionUrl).toContain('/vaults/vault-1/items/item-1/pdf/session');
    expect((sessionInit.headers as Record<string, string>)['Authorization']).toBe('Bearer rhk_test_key');

    const [driveUrl, driveInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(driveUrl).toBe('https://drive.example/upload-session');
    expect(driveInit.method).toBe('PUT');
    expect((driveInit.headers as Record<string, string>)['Content-Type']).toBe('application/pdf');
    expect((driveInit.headers as Record<string, string>)['Content-Length']).toBe(String(pdf.length));
    expect(driveInit.body).toBe(pdf);

    const [completeUrl, completeInit] = fetchMock.mock.calls[2] as [string, RequestInit];
    expect(completeUrl).toContain('/vaults/vault-1/items/item-1/pdf/complete');
    expect(JSON.parse(String(completeInit.body))).toEqual({
      file_id: 'drive-file-1',
      web_view_link: 'https://drive.example/view',
    });
  });
});

describe('one error path', () => {
  afterEach(() => { vi.restoreAllMocks(); delete process.env['REFHUB_API_KEY']; });

  function captureExit() {
    const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const exit = vi.spyOn(process, 'exit').mockImplementation(((code?: number) => { throw new Error(`exit ${code}`); }) as never);
    return { stderr: () => stderr.mock.calls.map((c) => String(c[0])).join(''), exit };
  }

  it('run() prints a usage error as { error: { code, message } } and exits 2', async () => {
    const out = captureExit();
    await expect(run(async () => { throw new UsageError('confirm_required', 'Pass --confirm.'); })).rejects.toThrow('exit 2');
    expect(JSON.parse(out.stderr())).toEqual({ error: { code: 'confirm_required', message: 'Pass --confirm.' } });
  });

  it("run() prints an API error's details, e.g. the existing item for a duplicate", async () => {
    mockFetch({ error: { code: 'duplicate_doi', message: 'DOI 10.1/x is already in this vault', details: { item_id: 'vp1', title: 'T' } }, meta: { request_id: 'req_9' } }, false, 409);
    const out = captureExit();
    const client = new RefHubClient('rhk_test_key');
    await expect(run(() => client.listVaults())).rejects.toThrow('exit 1');
    expect(JSON.parse(out.stderr())).toEqual({ error: { code: 'duplicate_doi', message: 'DOI 10.1/x is already in this vault', request_id: 'req_9', details: { item_id: 'vp1', title: 'T' } } });
  });

  it('run() leaves details out when the API sends none', async () => {
    mockFetch({ error: { code: 'vault_not_found', message: 'nope' }, meta: { request_id: 'req_10' } }, false, 404);
    const out = captureExit();
    await expect(run(() => new RefHubClient('rhk_test_key').listVaults())).rejects.toThrow('exit 1');
    expect(JSON.parse(out.stderr()).error).not.toHaveProperty('details');
  });

  it('action() reports a usage error before it needs an API key', async () => {
    delete process.env['REFHUB_API_KEY'];
    const out = captureExit();
    const handler = action(async ({ getClient }) => {
      throw new UsageError('missing_input', 'Provide --file.');
      getClient();
    });
    await expect(handler({}, { optsWithGlobals: () => ({}) })).rejects.toThrow('exit 2');
    expect(JSON.parse(out.stderr()).error.code).toBe('missing_input');
  });

  it('action() resolves the client when the command asks for it, once', async () => {
    process.env['REFHUB_API_KEY'] = 'rhk_test_key';
    const seen: RefHubClient[] = [];
    await action(async ({ args, opts, getClient }) => {
      expect(args).toEqual(['v1']);
      expect(opts).toEqual({ confirm: true });
      seen.push(getClient(), getClient());
    })('v1', { confirm: true }, { optsWithGlobals: () => ({}) });
    expect(seen[0]).toBeInstanceOf(RefHubClient);
    expect(seen[1]).toBe(seen[0]);
  });
});
