// tests/format.test.ts
import { describe, it, expect, vi, afterEach } from 'vitest';
import { format } from '../src/format.js';

describe('format', () => {
  afterEach(() => vi.restoreAllMocks());

  it('writes JSON to stdout in JSON mode', () => {
    const spy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    format({ data: [{ id: '1', name: 'Test' }] }, false);
    const raw = String(spy.mock.calls[0]?.[0]);
    const parsed = JSON.parse(raw);
    expect(parsed.data[0].id).toBe('1');
  });

  it('JSON mode output ends with newline', () => {
    const spy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    format({ data: [] }, false);
    expect(String(spy.mock.calls[0]?.[0])).toMatch(/\n$/);
  });

  it('falls back to JSON in table mode when there is no data object', () => {
    const spy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    format({ ok: true }, true);
    const raw = String(spy.mock.calls[0]?.[0]);
    expect(JSON.parse(raw)).toEqual({ ok: true });
  });

  it('falls back to JSON when array is empty in table mode', () => {
    const spy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    format({ data: [] }, true, ['id', 'name']);
    const raw = String(spy.mock.calls[0]?.[0]);
    const parsed = JSON.parse(raw);
    expect(parsed.data).toEqual([]);
  });

  it('renders table with specified columns in table mode', () => {
    const spy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    format({ data: [{ id: 'v1', name: 'Vault A', visibility: 'private', extra: 'ignored' }] }, true, ['id', 'name', 'visibility']);
    const output = String(spy.mock.calls[0]?.[0]);
    expect(output).toContain('id');
    expect(output).toContain('name');
    expect(output).toContain('Vault A');
    expect(output).not.toContain('extra');
  });

  it('uses all object keys as columns when columns not specified in table mode', () => {
    const spy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    format({ data: [{ id: 'v1', name: 'Vault A' }] }, true);
    const output = String(spy.mock.calls[0]?.[0]);
    expect(output).toContain('id');
    expect(output).toContain('Vault A');
  });

  it('table mode renders a single object as a key/value table', () => {
    const spy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    format({ data: { id: 'v1', name: 'Vault', tags: ['a', 'b'], archived_at: null } }, true);
    // Table borders carry color codes; compare the text.
    const out = String(spy.mock.calls[0][0]).replace(/\u001b\[[0-9;]*m/g, '');
    spy.mockRestore();
    expect(out).not.toContain('"data"');
    const rows = out.split('\n').filter((l) => l.includes('│'));
    expect(rows.some((l) => /id\s+│\s+v1/.test(l))).toBe(true);
    expect(rows.some((l) => /name\s+│\s+Vault/.test(l))).toBe(true);
    expect(rows.some((l) => /tags\s+│\s+\["a","b"\]/.test(l))).toBe(true);
    expect(rows.some((l) => l.includes('archived_at') && !l.includes('null'))).toBe(true);
  });
});

