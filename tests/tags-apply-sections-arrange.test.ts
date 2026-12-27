// `tags apply` (POST /tags/apply) and `sections arrange` (POST /sections/arrange), API 3.22.0
// (refhub-io/.netlify#143): several papers' tags, or a vault's sections, in one go, all or nothing.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { writeFileSync, unlinkSync } from 'fs';
import { Command } from 'commander';
import { RefHubClient } from '../src/client.js';
import { handleTagApply, registerTags } from '../src/commands/tags.js';
import { handleSectionsArrange } from '../src/commands/sections.js';

function mockFetch(body: unknown) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve(body), text: () => Promise.resolve(JSON.stringify(body)) }));
}
const sent = () => {
  const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
  return { url: new URL(url), method: init.method, body: JSON.parse(String(init.body)) };
};

describe('tags apply and sections arrange', () => {
  let client: RefHubClient;
  beforeEach(() => {
    client = new RefHubClient('rhk_test');
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('applyTags posts the papers and only the tag lists given', async () => {
    mockFetch({ data: {} });
    await client.applyTags('v1', { item_ids: ['i1', 'i2'], add_names: ['user study'] });
    const { url, method, body } = sent();
    expect([method, url.pathname]).toEqual(['POST', '/api/v1/vaults/v1/tags/apply']);
    expect(body).toEqual({ item_ids: ['i1', 'i2'], add_names: ['user study'] });
  });

  it('tags apply: --items and --add/--remove are comma lists, --add-name repeats', async () => {
    mockFetch({ data: {} });
    await handleTagApply(client, 'v1', { items: 'i1, i2', add: 't1', addName: ['user study', 'Survey'], remove: 't2,t3' }, false);
    expect(sent().body).toEqual({ item_ids: ['i1', 'i2'], add: ['t1'], add_names: ['user study', 'Survey'], remove: ['t2', 't3'] });
  });

  it('tags apply needs something to add or remove', async () => {
    mockFetch({ data: {} });
    await expect(handleTagApply(client, 'v1', { items: 'i1' }, false)).rejects.toMatchObject({ name: 'UsageError', code: 'invalid_options' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('--add-name can be given more than once', () => {
    const program = new Command();
    registerTags(program);
    const apply = program.commands.find((c) => c.name() === 'tags')!.commands.find((c) => c.name() === 'apply')!;
    expect(typeof apply.options.find((o) => o.long === '--add-name')!.parseArg).toBe('function'); // collects each one
    expect(apply.options.find((o) => o.long === '--items')!.mandatory).toBe(true);
  });

  it('sections arrange posts the file: sections and/or remove_section_ids', async () => {
    mockFetch({ data: { section_ids: [], placed: 0, emptied: 0, removed: 1 } });
    const file = '/tmp/refhub-test-arrange.json';
    writeFileSync(file, JSON.stringify({ sections: [{ name: 'methods', item_ids: ['i1'] }], remove_section_ids: ['s9'] }));
    await handleSectionsArrange(client, 'v1', file, false);
    unlinkSync(file);
    const { url, method, body } = sent();
    expect([method, url.pathname]).toEqual(['POST', '/api/v1/vaults/v1/sections/arrange']);
    expect(body).toEqual({ sections: [{ name: 'methods', item_ids: ['i1'] }], remove_section_ids: ['s9'] });
  });

  it('sections arrange refuses a file that is not an arrangement', async () => {
    mockFetch({ data: {} });
    const file = '/tmp/refhub-test-arrange-bad.json';
    for (const content of ['[]', '{}', '{"sections": "x"}']) {
      writeFileSync(file, content);
      await expect(handleSectionsArrange(client, 'v1', file, false), content).rejects.toMatchObject({ name: 'UsageError', code: 'invalid_file' });
    }
    unlinkSync(file);
    expect(fetch).not.toHaveBeenCalled();
  });
});
