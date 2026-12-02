import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Command } from 'commander';
import { RefHubClient } from '../src/client.js';
import {
  handleRelationsList,
  handleRelationCreate,
  handleRelationUpdate,
  handleRelationDelete,
  registerRelations,
} from '../src/commands/relations.js';

function mockFetch(body: unknown, ok = true, status = 200) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok, status,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
  }));
}

describe('relation commands', () => {
  let client: RefHubClient;
  let stdoutSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    client = new RefHubClient('rhk_test');
    stdoutSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('handleRelationsList calls GET /relations', async () => {
    mockFetch({ data: [] });
    await handleRelationsList(client, 'v1', undefined, false);
    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      expect.stringContaining('/relations'),
      expect.any(Object)
    );
  });

  it('handleRelationsList passes type filter in query string', async () => {
    mockFetch({ data: [] });
    await handleRelationsList(client, 'v1', 'cites', false);
    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      expect.stringContaining('type=cites'),
      expect.any(Object)
    );
  });

  it('handleRelationCreate sends publication_id and related_publication_id', async () => {
    mockFetch({ data: { id: 'r1' } });
    await handleRelationCreate(client, 'v1', { pub: 'p1', related: 'p2', type: 'cites' }, false);
    const body = JSON.parse(String(vi.mocked(fetch).mock.calls[0]?.[1]?.body));
    expect(body.publication_id).toBe('p1');
    expect(body.related_publication_id).toBe('p2');
    expect(body.relation_type).toBe('cites');
  });

  it('handleRelationUpdate sends PATCH with relation_type', async () => {
    mockFetch({ data: { id: 'r1' } });
    await handleRelationUpdate(client, 'v1', 'r1', 'extends', false);
    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      expect.stringContaining('/relations/r1'),
      expect.objectContaining({ method: 'PATCH' })
    );
    const body = JSON.parse(String(vi.mocked(fetch).mock.calls[0]?.[1]?.body));
    expect(body.relation_type).toBe('extends');
  });

  it('handleRelationDelete calls DELETE', async () => {
    mockFetch({ data: { id: 'r1' } });
    await handleRelationDelete(client, 'v1', 'r1');
    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      expect.stringContaining('/relations/r1'),
      expect.objectContaining({ method: 'DELETE' })
    );
  });
});

describe('relation --type', () => {
  // Runs `relations <args>` through commander, and returns what it wrote to stderr, without exiting.
  async function parse(args: string[]) {
    const program = new Command().exitOverride();
    let err = '';
    program.configureOutput({ writeErr: (s) => { err += s; }, writeOut: () => {} });
    registerRelations(program);
    program.commands.forEach((c) => { c.exitOverride(); c.configureOutput({ writeErr: (s) => { err += s; }, writeOut: () => {} }); c.commands.forEach((sub) => { sub.exitOverride(); sub.configureOutput({ writeErr: (s) => { err += s; }, writeOut: () => {} }); }); });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await program.parseAsync(['node', 'refhub', 'relations', ...args]).catch(() => {});
    vi.unstubAllGlobals();
    return { err, fetched: fetchMock.mock.calls.length };
  }

  it('refuses an unknown type before calling the API, and lists the allowed ones', async () => {
    for (const cmd of [['list', '--vault', 'v1'], ['create', '--vault', 'v1', '--pub', 'p1', '--related', 'p2']]) {
      const { err, fetched } = await parse([...cmd, '--type', 'foo']);
      expect(fetched).toBe(0);
      expect(err).toMatch(/foo/);
      expect(err).toMatch(/cites.*extends.*builds_on.*contradicts.*reviews.*related/s);
    }
  });
});
