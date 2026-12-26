// `items changes` gets every changed item: API 3.16.0 pages the changes feed (up to 1,000 a page,
// meta.total), so the client follows the pages. An older API sends everything in one answer.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { RefHubClient } from '../src/client.js';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function pages(answers: unknown[]) {
  const fetchMock = vi.fn();
  for (const body of answers) fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body), headers: new Headers() });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('getChanges', () => {
  it('follows the pages until it has meta.total items', async () => {
    const fetchMock = pages([
      { data: [{ id: 'a' }, { id: 'b' }], meta: { total: 5, page: 1, per_page: 2 } },
      { data: [{ id: 'c' }, { id: 'd' }], meta: { total: 5, page: 2, per_page: 2 } },
      { data: [{ id: 'e' }], meta: { total: 5, page: 3, per_page: 2 } },
    ]);
    const result = await new RefHubClient('rhk_test').getChanges('v1', '2026-01-01');
    expect(result.data.map((item) => item.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(String(fetchMock.mock.calls[2][0])).toContain('page=3');
    expect(result.meta).toMatchObject({ total: 5 });
  });

  it('asks once of an API that sends no total (before 3.16.0)', async () => {
    const fetchMock = pages([{ data: [{ id: 'a' }], meta: { since: '2026-01-01' } }]);
    const result = await new RefHubClient('rhk_test').getChanges('v1', '2026-01-01');
    expect(result.data).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('stops on an empty page rather than asking forever', async () => {
    const fetchMock = pages([{ data: [{ id: 'a' }], meta: { total: 9, page: 1, per_page: 1 } }, { data: [], meta: { total: 9, page: 2, per_page: 1 } }]);
    await new RefHubClient('rhk_test').getChanges('v1', '2026-01-01');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
