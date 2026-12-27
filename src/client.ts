// src/client.ts
import type {
  ApiResponse, Vault, VaultDetail, Share,
  Item, UpsertResult, PreviewResult,
  Tag, Relation, BibTeXImportResult, AuditEntry, VaultStats, RelationType,
  SemanticScholarPaper, SemanticScholarDoiMetadata, Section, InboxItem, LibraryEntry, LibrarySearchMeta,
  TagApplyResult, SectionArrangement, SectionArrangeResult,
} from './types.js';

export class RefHubError extends Error {
  readonly code: string;
  readonly request_id: string;
  readonly status: number;
  readonly retry_after_seconds?: number;
  /** The API's `error.details`: e.g. the existing item for a duplicate, the allowed values for a bad one. */
  readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    request_id: string,
    retry_after_seconds?: number,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'RefHubError';
    this.status = status;
    this.code = code;
    this.request_id = request_id;
    this.retry_after_seconds = retry_after_seconds;
    this.details = details;
  }
}

/** The RefHubError for a failed response, with the retry hint when the API gives one. */
async function errorFromResponse(res: Response): Promise<RefHubError> {
  const payload = await res.json().catch(() => ({})) as Record<string, unknown>;
  const err = (payload['error'] ?? {}) as Record<string, unknown>;
  const details = err['details'] as Record<string, unknown> | undefined;
  const retryAfter = typeof details?.['retry_after_seconds'] === 'number'
    ? Number(details['retry_after_seconds'])
    : typeof payload['retry_after_seconds'] === 'number' ? payload['retry_after_seconds'] : undefined;
  return new RefHubError(
    res.status,
    String(err['code'] ?? 'unknown_error'),
    String(err['message'] ?? `HTTP ${res.status}`),
    String((payload['meta'] as Record<string, unknown> | undefined)?.['request_id'] ?? err['request_id'] ?? ''),
    retryAfter,
    details && typeof details === 'object' && !Array.isArray(details) ? details : undefined,
  );
}

/** A query string that's already encoded; `path` leaves it as is. */
class Query {
  constructor(readonly value: string) {}
}
const query = (qs: string) => new Query(qs);

/** A request path with every interpolated value encoded, so an id can't change the route. */
function path(strings: TemplateStringsArray, ...values: unknown[]): string {
  return strings.reduce((out, part, i) => {
    if (i === values.length) return out + part;
    const value = values[i];
    return out + part + (value instanceof Query ? value.value : encodeURIComponent(String(value)));
  }, '');
}

/** A mistake in how a command was called: printed as { error: { code, message } }, exit code 2. */
export class UsageError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = 'UsageError';
  }
}

export class RefHubClient {
  private readonly baseUrl = process.env['REFHUB_API_BASE_URL'] ?? 'https://refhub-api.netlify.app/api/v1';
  private readonly headers: Record<string, string>;

  constructor(apiKey: string) {
    this.headers = {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    };
  }

  private async req<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: this.headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw await errorFromResponse(res);
    return res.json() as Promise<T>;
  }

  private async reqText(method: string, path: string): Promise<string> {
    const res = await fetch(`${this.baseUrl}${path}`, { method, headers: this.headers });
    if (!res.ok) throw await errorFromResponse(res);
    return res.text();
  }

  // ── Vaults ──────────────────────────────────────────────────────────────────

  listVaults() {
    return this.req<ApiResponse<Vault[]>>('GET', '/vaults');
  }

  getVault(vaultId: string) {
    return this.req<ApiResponse<VaultDetail>>('GET', path`/vaults/${vaultId}`);
  }

  createVault(body: { name: string; description?: string; color?: string; visibility?: string; category?: string; abstract?: string }) {
    return this.req<ApiResponse<Vault>>('POST', '/vaults', body);
  }

  updateVault(vaultId: string, body: { name?: string; description?: string; color?: string; category?: string; abstract?: string }) {
    return this.req<ApiResponse<Vault>>('PATCH', path`/vaults/${vaultId}`, body);
  }

  deleteVault(vaultId: string) {
    return this.req<ApiResponse<{ id: string }>>('DELETE', path`/vaults/${vaultId}`);
  }

  /** Permanently archives the vault. There is no unarchive — this cannot be undone. */
  archiveVault(vaultId: string) {
    return this.req<ApiResponse<Vault>>('POST', path`/vaults/${vaultId}/archive`);
  }

  setVaultVisibility(vaultId: string, body: { visibility: string; public_slug?: string }) {
    return this.req<ApiResponse<Vault>>('PATCH', path`/vaults/${vaultId}/visibility`, body);
  }

  listShares(vaultId: string) {
    return this.req<ApiResponse<Share[]>>('GET', path`/vaults/${vaultId}/shares`);
  }

  addShare(vaultId: string, body: { email: string; role: 'viewer' | 'editor'; name?: string }) {
    return this.req<ApiResponse<Share>>('POST', path`/vaults/${vaultId}/shares`, body);
  }

  updateShare(vaultId: string, shareId: string, body: { role: 'viewer' | 'editor' }) {
    return this.req<ApiResponse<Share>>('PATCH', path`/vaults/${vaultId}/shares/${shareId}`, body);
  }

  removeShare(vaultId: string, shareId: string) {
    return this.req<ApiResponse<{ id: string }>>('DELETE', path`/vaults/${vaultId}/shares/${shareId}`);
  }

  // ── Items ────────────────────────────────────────────────────────────────────

  listItems(vaultId: string, params: { page?: number; limit?: number } = {}) {
    const q = new URLSearchParams();
    if (params.page !== undefined) q.set('page', String(params.page));
    if (params.limit !== undefined) q.set('per_page', String(params.limit));
    const qs = q.toString() ? `?${q}` : '';
    return this.req<ApiResponse<Item[]>>('GET', path`/vaults/${vaultId}/items${query(qs)}`);
  }

  getItem(vaultId: string, itemId: string) {
    return this.req<ApiResponse<Item>>('GET', path`/vaults/${vaultId}/items/${itemId}`);
  }

  addItems(vaultId: string, items: Array<{ title: string; authors?: string[]; year?: number; doi?: string; url?: string; tag_ids?: string[]; notes?: string; pdf_url?: string }>) {
    return this.req<ApiResponse<Item[]>>('POST', path`/vaults/${vaultId}/items`, { items });
  }

  updateItem(vaultId: string, itemId: string, body: {
    title?: string; authors?: string[]; year?: number; doi?: string; url?: string; tag_ids?: string[]; notes?: string; pdf_url?: string;
    section_id?: string | null; section_position?: number; featured?: boolean; featured_note?: string | null;
  }) {
    return this.req<ApiResponse<Item>>('PATCH', path`/vaults/${vaultId}/items/${itemId}`, body);
  }

  deleteItem(vaultId: string, itemId: string) {
    return this.req<ApiResponse<{ id: string }>>('DELETE', path`/vaults/${vaultId}/items/${itemId}`);
  }

  upsertItems(vaultId: string, items: unknown[], idempotencyKey?: string) {
    return this.req<ApiResponse<UpsertResult>>('POST', path`/vaults/${vaultId}/items/upsert`, {
      items,
      ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
    });
  }

  previewImport(vaultId: string, items: unknown[]) {
    return this.req<ApiResponse<PreviewResult>>('POST', path`/vaults/${vaultId}/items/import-preview`, { items });
  }

  searchItems(vaultId: string, params: { q?: string; author?: string; year?: number; doi?: string; tag_id?: string; page?: number; limit?: number }) {
    const q = new URLSearchParams();
    if (params.q) q.set('q', params.q);
    if (params.author) q.set('author', params.author);
    if (params.year !== undefined) q.set('year', String(params.year));
    if (params.doi) q.set('doi', params.doi);
    if (params.tag_id) q.set('tag', params.tag_id);
    if (params.page !== undefined) q.set('page', String(params.page));
    if (params.limit !== undefined) q.set('per_page', String(params.limit));
    const qs = q.toString() ? `?${q}` : '';
    return this.req<ApiResponse<Item[]>>('GET', path`/vaults/${vaultId}/search${query(qs)}`);
  }

  /** Every paper the key can read (a vault-limited key: only its vaults), a page at a time by cursor. */
  searchLibrary(params: { q?: string; author?: string; year?: number; doi?: string; tag_id?: string; limit?: number; cursor?: string }) {
    const q = new URLSearchParams();
    if (params.q) q.set('q', params.q);
    if (params.author) q.set('author', params.author);
    if (params.year !== undefined) q.set('year', String(params.year));
    if (params.doi) q.set('doi', params.doi);
    if (params.tag_id) q.set('tag', params.tag_id);
    if (params.limit !== undefined) q.set('per_page', String(params.limit));
    if (params.cursor) q.set('cursor', params.cursor);
    const qs = q.toString() ? `?${q}` : '';
    return this.req<ApiResponse<LibraryEntry[]> & { meta: LibrarySearchMeta }>('GET', path`/search${query(qs)}`);
  }

  getStats(vaultId: string) {
    return this.req<ApiResponse<VaultStats>>('GET', path`/vaults/${vaultId}/stats`);
  }

  /**
   * Every item changed since a time. API 3.16.0+ pages the feed (up to 1,000 a page, meta.total),
   * so this follows the pages; an older API sends everything in one answer, with no total.
   */
  async getChanges(vaultId: string, since: string) {
    type Page = ApiResponse<Item[]> & { meta?: { total?: number } & Record<string, unknown> };
    const items: Item[] = [];
    let last: Page | undefined;
    for (let page = 1; ; page += 1) {
      last = await this.req<Page>('GET', path`/vaults/${vaultId}/changes?since=${since}&page=${String(page)}`);
      items.push(...last.data);
      const total = last.meta?.total;
      if (typeof total !== 'number' || last.data.length === 0 || items.length >= total) break;
    }
    return { ...last, data: items };
  }

  // ── Tags ─────────────────────────────────────────────────────────────────────

  listTags(vaultId: string) {
    return this.req<ApiResponse<Tag[]>>('GET', path`/vaults/${vaultId}/tags`);
  }

  createTag(vaultId: string, body: { name: string; color?: string; parent_id?: string }) {
    return this.req<ApiResponse<Tag>>('POST', path`/vaults/${vaultId}/tags`, body);
  }

  updateTag(vaultId: string, tagId: string, body: { name?: string; color?: string; parent_id?: string }) {
    return this.req<ApiResponse<Tag>>('PATCH', path`/vaults/${vaultId}/tags/${tagId}`, body);
  }

  deleteTag(vaultId: string, tagId: string) {
    return this.req<ApiResponse<{ id: string }>>('DELETE', path`/vaults/${vaultId}/tags/${tagId}`);
  }

  attachTags(vaultId: string, itemId: string, tagIds: string[]) {
    return this.req<ApiResponse<{ item_id: string; tag_ids: string[] }>>('POST', path`/vaults/${vaultId}/tags/attach`, { item_id: itemId, tag_ids: tagIds });
  }

  detachTags(vaultId: string, itemId: string, tagIds: string[]) {
    return this.req<ApiResponse<{ item_id: string; tag_ids: string[] }>>('POST', path`/vaults/${vaultId}/tags/detach`, { item_id: itemId, tag_ids: tagIds });
  }

  /** Add and remove tags on up to 50 papers in one go, all or nothing (API 3.22.0+). Names a vault lacks are created. */
  applyTags(vaultId: string, body: { item_ids: string[]; add?: string[]; add_names?: string[]; remove?: string[] }) {
    return this.req<ApiResponse<TagApplyResult>>('POST', path`/vaults/${vaultId}/tags/apply`, body);
  }

  // ── Sections ─────────────────────────────────────────────────────────────────

  listSections(vaultId: string) {
    return this.req<ApiResponse<Section[]>>('GET', path`/vaults/${vaultId}/sections`);
  }

  createSection(vaultId: string, body: { name: string; description?: string; position?: number }) {
    return this.req<ApiResponse<Section>>('POST', path`/vaults/${vaultId}/sections`, body);
  }

  updateSection(vaultId: string, sectionId: string, body: { name?: string; description?: string; position?: number }) {
    return this.req<ApiResponse<Section>>('PATCH', path`/vaults/${vaultId}/sections/${sectionId}`, body);
  }

  /** The owner's sections in one go: make, rename, order, fill and remove, all or nothing (API 3.22.0+). */
  arrangeSections(vaultId: string, body: SectionArrangement) {
    return this.req<ApiResponse<SectionArrangeResult>>('POST', path`/vaults/${vaultId}/sections/arrange`, body);
  }

  deleteSection(vaultId: string, sectionId: string) {
    return this.req<ApiResponse<{ id: string }>>('DELETE', path`/vaults/${vaultId}/sections/${sectionId}`);
  }

  // ── Relations ────────────────────────────────────────────────────────────────

  listRelations(vaultId: string, type?: string) {
    const qs = type ? `?type=${encodeURIComponent(type)}` : '';
    return this.req<ApiResponse<Relation[]>>('GET', path`/vaults/${vaultId}/relations${query(qs)}`);
  }

  createRelation(vaultId: string, body: { publication_id: string; related_publication_id: string; relation_type?: RelationType }) {
    return this.req<ApiResponse<Relation>>('POST', path`/vaults/${vaultId}/relations`, body);
  }

  updateRelation(vaultId: string, relationId: string, body: { relation_type: RelationType }) {
    return this.req<ApiResponse<Relation>>('PATCH', path`/vaults/${vaultId}/relations/${relationId}`, body);
  }

  deleteRelation(vaultId: string, relationId: string) {
    return this.req<ApiResponse<{ id: string }>>('DELETE', path`/vaults/${vaultId}/relations/${relationId}`);
  }

  // ── Inbox ────────────────────────────────────────────────────────────────────
  // Account-scoped, not vault-scoped -- an inbox item has no vault until accept()
  // files it into one, unlike every other resource above.

  listInbox(params: { page?: number; limit?: number } = {}) {
    const q = new URLSearchParams();
    if (params.page !== undefined) q.set('page', String(params.page));
    if (params.limit !== undefined) q.set('per_page', String(params.limit));
    const qs = q.toString() ? `?${q}` : '';
    return this.req<ApiResponse<InboxItem[]>>('GET', path`/inbox${query(qs)}`);
  }

  captureInboxDoi(doi: string) {
    return this.req<ApiResponse<InboxItem>>('POST', '/inbox', { source_type: 'doi', source_ref: doi });
  }

  captureInboxBibtex(bibtex: string) {
    return this.req<ApiResponse<InboxItem[]>>('POST', '/inbox', { source_type: 'bibtex', source_ref: bibtex });
  }

  captureInboxManual(title: string) {
    return this.req<ApiResponse<InboxItem>>('POST', '/inbox', { source_type: 'manual', parsed_fields: { title } });
  }

  acceptInboxItem(itemId: string, vaultId: string, tagIds: string[] = []) {
    return this.req<ApiResponse<{ vault_publication_id: string; publication_id: string }>>(
      'POST', path`/inbox/${itemId}/accept`, { vault_id: vaultId, tag_ids: tagIds },
    );
  }

  rejectInboxItem(itemId: string) {
    return this.req<ApiResponse<{ id: string }>>('POST', path`/inbox/${itemId}/reject`);
  }

  mergeInboxItem(itemId: string) {
    return this.req<ApiResponse<{ id: string; filed_publication_id: string }>>('POST', path`/inbox/${itemId}/merge`);
  }

  postponeInboxItem(itemId: string) {
    return this.req<ApiResponse<{ id: string; sort_order: number }>>('POST', path`/inbox/${itemId}/postpone`);
  }

  deleteInboxItem(itemId: string) {
    return this.req<ApiResponse<{ id: string }>>('DELETE', path`/inbox/${itemId}`);
  }

  // ── Import ───────────────────────────────────────────────────────────────────

  importDoi(vaultId: string, doi: string, tagIds: string[] = []) {
    return this.req<ApiResponse<Item>>('POST', path`/vaults/${vaultId}/import/doi`, { doi, tag_ids: tagIds });
  }

  importBibtex(vaultId: string, bibtex: string, tagIds: string[] = []) {
    // The API's field is `content`; `bibtex` only works from API 2.17.11 on.
    return this.req<ApiResponse<BibTeXImportResult>>('POST', path`/vaults/${vaultId}/import/bibtex`, { content: bibtex, tag_ids: tagIds });
  }

  importUrl(vaultId: string, url: string, tagIds: string[] = [], title?: string) {
    return this.req<ApiResponse<Item>>('POST', path`/vaults/${vaultId}/import/url`, { url, tag_ids: tagIds, ...(title ? { title } : {}) });
  }

  // ── Export ───────────────────────────────────────────────────────────────────

  exportVault(vaultId: string, format: 'json' | 'bibtex' = 'json') {
    return this.reqText('GET', path`/vaults/${vaultId}/export?format=${format}`);
  }

  // ── Audit ────────────────────────────────────────────────────────────────────

  getAudit(vaultId: string, params: { since?: string; until?: string; limit?: number; page?: number } = {}) {
    const q = new URLSearchParams();
    if (params.since) q.set('since', params.since);
    if (params.until) q.set('until', params.until);
    if (params.limit !== undefined) q.set('per_page', String(params.limit));
    if (params.page !== undefined) q.set('page', String(params.page));
    const qs = q.toString() ? `?${q}` : '';
    return this.req<ApiResponse<AuditEntry[]>>('GET', path`/vaults/${vaultId}/audit${query(qs)}`);
  }

  // ── Semantic Scholar discovery/enrichment ──────────────────────────────────

  doiMetadata(doi: string): Promise<SemanticScholarDoiMetadata | null> {
    return this.req<ApiResponse<SemanticScholarDoiMetadata | null>>(
      'POST',
      '/semantic-scholar/doi-metadata',
      { doi },
    ).then((result) => result.data);
  }

  semanticScholarLookup(body: { doi?: string; title?: string }) {
    return this.req<ApiResponse<{ paper_id: string }>>(
      'POST',
      '/semantic-scholar/lookup',
      body,
    );
  }

  semanticScholarSearch(query: string, limit?: number) {
    return this.req<ApiResponse<SemanticScholarPaper[]>>(
      'POST',
      '/semantic-scholar/search',
      { query, ...(limit !== undefined ? { limit } : {}) },
    );
  }

  semanticScholarPaperList(kind: 'recommendations' | 'related' | 'references' | 'citations' | 'cited-by', paperId: string, limit?: number) {
    return this.req<ApiResponse<SemanticScholarPaper[]>>(
      'POST',
      path`/semantic-scholar/${kind}`,
      { paper_id: paperId, ...(limit !== undefined ? { limit } : {}) },
    );
  }

  createItemPdfUploadSession(vaultId: string, itemId: string): Promise<ApiResponse<PdfUploadSession>> {
    return this.req<ApiResponse<PdfUploadSession>>(
      'POST',
      path`/vaults/${vaultId}/items/${itemId}/pdf/session`,
      {},
    );
  }

  completeItemPdfUpload(
    vaultId: string,
    itemId: string,
    body: { file_id: string; web_view_link?: string | null; source_url?: string | null },
  ): Promise<ApiResponse<PdfUploadResult>> {
    return this.req<ApiResponse<PdfUploadResult>>(
      'POST',
      path`/vaults/${vaultId}/items/${itemId}/pdf/complete`,
      body,
    );
  }

  /**
   * The only PDF upload mechanism: create a resumable session, PUT the bytes
   * directly to Google Drive, then record completion. Works at any file
   * size — there is no raw-bytes upload path.
   */
  async uploadItemPdf(vaultId: string, itemId: string, pdfBuffer: Buffer): Promise<ApiResponse<PdfUploadResult>> {
    const session = await this.createItemPdfUploadSession(vaultId, itemId);
    const driveResponse = await fetch(session.data.upload_url, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Length': String(pdfBuffer.length),
      },
      body: pdfBuffer as unknown as BodyInit,
    });

    if (!driveResponse.ok) {
      const body = await driveResponse.text().catch(() => '');
      throw new Error(`Google Drive resumable upload failed (${driveResponse.status})${body ? `: ${body}` : ''}`);
    }

    const driveUpload = await driveResponse.json().catch(() => ({})) as DriveUploadMetadata;
    if (!driveUpload.id) {
      throw new Error('Google Drive upload completed without returning a file id');
    }

    return this.completeItemPdfUpload(vaultId, itemId, {
      file_id: driveUpload.id,
      web_view_link: driveUpload.webViewLink ?? null,
    });
  }

  /**
   * The item's PDF from your Google Drive (API 2.11.0+). The API answers with a redirect to a link
   * valid for a minute, which streams the file; fetch follows it. Only your own copy: the one whose
   * link items carry as drive_pdf_url.
   */
  async downloadItemPdf(vaultId: string, itemId: string): Promise<PdfDownload> {
    const res = await fetch(`${this.baseUrl}${path`/vaults/${vaultId}/items/${itemId}/pdf/content`}`, {
      headers: { Authorization: this.headers['Authorization'] },
    });
    if (!res.ok) throw await errorFromResponse(res);
    const type = res.headers.get('content-type') ?? '';
    if (!res.body || !/application\/(pdf|octet-stream)/i.test(type)) {
      throw new RefHubError(502, 'unexpected_response', `Expected a PDF, got ${type || 'no content type'}`, '');
    }
    const length = Number(res.headers.get('content-length'));
    return {
      body: res.body,
      filename: filenameFromDisposition(res.headers.get('content-disposition')),
      size: Number.isFinite(length) && length > 0 ? length : null,
    };
  }

}

export interface PdfUploadResult {
  attempted: boolean;
  stored: boolean;
  provider: string;
  fileId?: string;
  folderId?: string;
  folderName?: string;
  /** URL of the stored copy at `provider` (e.g. Google Drive) — distinct from `pdf_url` (the publisher-hosted PDF link) on Item. */
  driveUrl?: string;
  sourceUrl?: string | null;
}

export interface PdfDownload {
  body: ReadableStream<Uint8Array>;
  /** The file's name in Drive, from Content-Disposition. */
  filename: string | null;
  size: number | null;
}

/** The filename in a Content-Disposition header, if it has one. */
export function filenameFromDisposition(header: string | null): string | null {
  const match = /filename="([^"]*)"/i.exec(header ?? '') ?? /filename=([^;]+)/i.exec(header ?? '');
  return match?.[1]?.trim() || null;
}

export interface PdfUploadSession {
  upload_url: string;
  file_name?: string;
}

interface DriveUploadMetadata {
  id?: string;
  name?: string;
  webViewLink?: string;
  webContentLink?: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

export function resolveClient(apiKey?: string): RefHubClient {
  const key = apiKey ?? process.env['REFHUB_API_KEY'];
  if (!key) {
    process.stderr.write(
      JSON.stringify({ error: { code: 'missing_api_key', message: 'No API key found. Set REFHUB_API_KEY or pass --api-key.' } }) + '\n',
    );
    process.exit(3);
  }
  return new RefHubClient(key);
}

export async function run(fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch (err) {
    if (err instanceof UsageError) {
      process.stderr.write(JSON.stringify({ error: { code: err.code, message: err.message } }) + '\n');
      process.exit(2);
    }
    if (err instanceof RefHubError) {
      process.stderr.write(
        JSON.stringify({
          error: {
            code: err.code,
            message: err.message,
            request_id: err.request_id,
            ...(err.retry_after_seconds !== undefined ? { retry_after_seconds: err.retry_after_seconds } : {}),
            ...(err.details ? { details: err.details } : {}),
          },
        }) + '\n',
      );
      process.exit(err.status === 401 ? 3 : 1);
    }
    process.stderr.write(
      JSON.stringify({ error: { code: 'unexpected_error', message: String(err) } }) + '\n',
    );
    process.exit(1);
  }
}

/** What a command's action gets: its positional arguments, its options, the global options, and
 * the API client, resolved only when first asked for, so usage errors can come first. */
export interface ActionContext {
  args: string[];
  opts: Record<string, any>;
  g: Record<string, any>;
  getClient: () => RefHubClient;
}

/** Wraps a command's action: one place resolves the client and turns errors into output and an
 * exit code (see run()). */
export function action(fn: (ctx: ActionContext) => Promise<void>) {
  return async (...received: unknown[]): Promise<void> => {
    const cmd = received[received.length - 1] as { optsWithGlobals: () => Record<string, any> };
    const opts = received[received.length - 2] as Record<string, any>;
    const g = cmd.optsWithGlobals();
    let client: RefHubClient | undefined;
    const getClient = () => (client ??= resolveClient(g['apiKey']));
    await run(() => fn({ args: received.slice(0, -2) as string[], opts, g, getClient }));
  };
}
