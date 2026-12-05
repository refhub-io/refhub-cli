// tests/pdf-download.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RefHubClient, RefHubError, UsageError, filenameFromDisposition } from '../src/client.js';
import { handlePdfDownload } from '../src/commands/pdf.js';

const pdf = (body = '%PDF-1.7 test bytes', headers: Record<string, string> = {}) =>
  new Response(body, {
    status: 200,
    headers: { 'content-type': 'application/pdf', 'content-disposition': 'attachment; filename="Attention Is All You Need.pdf"', ...headers },
  });
const apiError = (status: number, code: string) =>
  new Response(JSON.stringify({ error: { code, message: `${code} message` }, meta: { request_id: 'req-1' } }), { status, headers: { 'content-type': 'application/json' } });

describe('handlePdfDownload', () => {
  let dir: string;
  let client: RefHubClient;
  let stdout: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'refhub-pdf-'));
    client = new RefHubClient('rhk_test');
    stdout = '';
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => { stdout += String(chunk); return true; });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    rmSync(dir, { recursive: true, force: true });
  });

  it('saves the PDF and reports where, from the content route with the API key', async () => {
    const fetchMock = vi.fn().mockResolvedValue(pdf());
    vi.stubGlobal('fetch', fetchMock);
    const output = join(dir, 'paper.pdf');

    await handlePdfDownload(client, 'vault 1', 'item/1', output, false, false);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/vaults\/vault%201\/items\/item%2F1\/pdf\/content$/);
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer rhk_test');
    expect(readFileSync(output, 'utf8')).toBe('%PDF-1.7 test bytes');
    expect(JSON.parse(stdout)).toEqual({ data: { path: output, bytes: 19, filename: 'Attention Is All You Need.pdf' } });
    expect(readdirSync(dir)).toEqual(['paper.pdf']); // no partial file left behind
  });

  it('refuses to replace an existing file without --force, before downloading', async () => {
    const fetchMock = vi.fn().mockResolvedValue(pdf());
    vi.stubGlobal('fetch', fetchMock);
    const output = join(dir, 'paper.pdf');
    writeFileSync(output, 'mine');

    await expect(handlePdfDownload(client, 'v', 'i', output, false, false)).rejects.toBeInstanceOf(UsageError);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(readFileSync(output, 'utf8')).toBe('mine');

    await handlePdfDownload(client, 'v', 'i', output, true, false);
    expect(readFileSync(output, 'utf8')).toBe('%PDF-1.7 test bytes');
  });

  it('passes the API\'s errors through, and writes nothing', async () => {
    const output = join(dir, 'paper.pdf');
    for (const [status, code] of [[404, 'pdf_not_found'], [409, 'google_drive_not_linked'], [413, 'pdf_too_large'], [410, 'download_link_expired']] as const) {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(apiError(status, code)));
      await expect(handlePdfDownload(client, 'v', 'i', output, false, false)).rejects.toMatchObject({ status, code });
    }
    expect(existsSync(output)).toBe(false);
  });

  it('refuses a response that isn\'t a PDF', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } })));
    await expect(handlePdfDownload(client, 'v', 'i', join(dir, 'x.pdf'), false, false)).rejects.toBeInstanceOf(RefHubError);
    expect(readdirSync(dir)).toEqual([]);
  });

  it('removes the partial file when the stream fails halfway', async () => {
    const failing = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('%PDF-1.7 part'));
        controller.error(new Error('connection reset'));
      },
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(failing, { status: 200, headers: { 'content-type': 'application/pdf' } })));
    await expect(handlePdfDownload(client, 'v', 'i', join(dir, 'x.pdf'), false, false)).rejects.toThrow('connection reset');
    expect(readdirSync(dir)).toEqual([]);
  });
});

describe('filenameFromDisposition', () => {
  it('reads quoted and bare filenames', () => {
    expect(filenameFromDisposition('attachment; filename="a b.pdf"')).toBe('a b.pdf');
    expect(filenameFromDisposition('attachment; filename=a.pdf')).toBe('a.pdf');
    expect(filenameFromDisposition(null)).toBeNull();
  });
});
