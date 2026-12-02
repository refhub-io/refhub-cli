// src/client.ts
import type {
  ApiResponse, Vault, VaultDetail, Share,
  Item, UpsertResult, PreviewResult,
  Tag, Relation, BibTeXImportResult, AuditEntry, VaultStats, RelationType,
  SemanticScholarPaper, SemanticScholarDoiMetadata, Section, InboxItem,
} from './types.js';

export class RefHubError extends Error {
  readonly code: string;
  readonly request_id: string;
  readonly status: number;
  readonly retry_after_seconds?: number;

  constructor(
    status: number,
    code: string,
    message: string,
    request_id: string,
    retry_after_seconds?: number,
  ) {
    super(message);
    this.name = 'RefHubError';
    this.status = status;
    this.code = code;
    this.request_id = request_id;
    this.retry_after_seconds = retry_after_seconds;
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
    if (!res.ok) {
      const payload = await res.json().catch(() => ({})) as Record<string, unknown>;
      const err = (payload['error'] ?? {}) as Record<string, unknown>;
      throw new RefHubError(
        res.status,
        String(err['code'] ?? 'unknown_error'),
        String(err['message'] ?? `HTTP ${res.status}`),
        String((payload['meta'] as Record<string, unknown> | undefined)?.['request_id'] ?? err['request_id'] ?? ''),
        typeof (err['details'] as Record<string, unknown> | undefined)?.['retry_after_seconds'] === 'number'
          ? Number((err['details'] as Record<string, unknown>)['retry_after_seconds'])
          : typeof payload['retry_after_seconds'] === 'number' ? payload['retry_after_seconds'] : undefined,
      );
    }
    return res.json() as Promise<T>;
  }

  private async reqText(method: string, path: string): Promise<string> {
    const res = await fetch(`${this.baseUrl}${path}`, { method, headers: this.headers });
    if (!res.ok) {
      const payload = await res.json().catch(() => ({})) as Record<string, unknown>;
      const err = (payload['error'] ?? {}) as Record<string, unknown>;
      throw new RefHubError(
        res.status,
        String(err['code'] ?? 'unknown_error'),
        String(err['message'] ?? `HTTP ${res.status}`),
        String((payload['meta'] as Record<string, unknown> | undefined)?.['request_id'] ?? err['request_id'] ?? ''),
      );
    }
    return res.text();
  }

  // ── Vaults ──────────────────────────────────────────────────────────────────

  listVaults() {
    return this.req<ApiResponse<Vault[]>>('GET', '/vaults');
  }

  getVault(vaultId: string) {
    return this.req<ApiResponse<VaultDetail>>('GET', `/vaults/${vaultId}`);
  }

  createVault(body: { name: string; description?: string; color?: string; visibility?: string; category?: string; abstract?: string }) {
    return this.req<ApiResponse<Vault>>('POST', '/vaults', body);
  }

  updateVault(vaultId: string, body: { name?: string; description?: string; color?: string; category?: string; abstract?: string }) {
    return this.req<ApiResponse<Vault>>('PATCH', `/vaults/${vaultId}`, body);
  }

  deleteVault(vaultId: string) {
    return this.req<ApiResponse<{ id: string }>>('DELETE', `/vaults/${vaultId}`);
  }

  /** Permanently archives the vault. There is no unarchive — this cannot be undone. */
  archiveVault(vaultId: string) {
    return this.req<ApiResponse<Vault>>('POST', `/vaults/${vaultId}/archive`);
  }

  setVaultVisibility(vaultId: string, body: { visibility: string; public_slug?: string }) {
    return this.req<ApiResponse<Vault>>('PATCH', `/vaults/${vaultId}/visibility`, body);
  }

  listShares(vaultId: string) {
    return this.req<ApiResponse<Share[]>>('GET', `/vaults/${vaultId}/shares`);
  }

  addShare(vaultId: string, body: { email: string; role: 'viewer' | 'editor'; name?: string }) {
    return this.req<ApiResponse<Share>>('POST', `/vaults/${vaultId}/shares`, body);
  }

  updateShare(vaultId: string, shareId: string, body: { role: 'viewer' | 'editor' }) {
    return this.req<ApiResponse<Share>>('PATCH', `/vaults/${vaultId}/shares/${shareId}`, body);
  }

  removeShare(vaultId: string, shareId: string) {
    return this.req<ApiResponse<{ id: string }>>('DELETE', `/vaults/${vaultId}/shares/${shareId}`);
  }

  // ── Items ────────────────────────────────────────────────────────────────────

  listItems(vaultId: string, params: { page?: number; limit?: number } = {}) {
    const q = new URLSearchParams();
    if (params.page !== undefined) q.set('page', String(params.page));
    if (params.limit !== undefined) q.set('per_page', String(params.limit));
    const qs = q.toString() ? `?${q}` : '';
    return this.req<ApiResponse<Item[]>>('GET', `/vaults/${vaultId}/items${qs}`);
  }

  getItem(vaultId: string, itemId: string) {
    return this.req<ApiResponse<Item>>('GET', `/vaults/${vaultId}/items/${itemId}`);
  }

  addItems(vaultId: string, items: Array<{ title: string; authors?: string[]; year?: number; doi?: string; url?: string; tag_ids?: string[]; notes?: string; pdf_url?: string }>) {
    return this.req<ApiResponse<Item[]>>('POST', `/vaults/${vaultId}/items`, { items });
  }

  updateItem(vaultId: string, itemId: string, body: {
    title?: string; authors?: string[]; year?: number; doi?: string; url?: string; tag_ids?: string[]; notes?: string; pdf_url?: string;
    section_id?: string | null; section_position?: number; featured?: boolean; featured_note?: string | null;
  }) {
    return this.req<ApiResponse<Item>>('PATCH', `/vaults/${vaultId}/items/${itemId}`, body);
  }

  deleteItem(vaultId: string, itemId: string) {
    return this.req<ApiResponse<{ id: string }>>('DELETE', `/vaults/${vaultId}/items/${itemId}`);
  }

  upsertItems(vaultId: string, items: unknown[], idempotencyKey?: string) {
    return this.req<ApiResponse<UpsertResult>>('POST', `/vaults/${vaultId}/items/upsert`, {
      items,
      ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
    });
  }

  previewImport(vaultId: string, items: unknown[]) {
    return this.req<ApiResponse<PreviewResult>>('POST', `/vaults/${vaultId}/items/import-preview`, { items });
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
    return this.req<ApiResponse<Item[]>>('GET', `/vaults/${vaultId}/search${qs}`);
  }

  getStats(vaultId: string) {
    return this.req<ApiResponse<VaultStats>>('GET', `/vaults/${vaultId}/stats`);
  }

  getChanges(vaultId: string, since: string) {
    return this.req<ApiResponse<Item[]>>('GET', `/vaults/${vaultId}/changes?since=${encodeURIComponent(since)}`);
  }

  // ── Tags ─────────────────────────────────────────────────────────────────────

  listTags(vaultId: string) {
    return this.req<ApiResponse<Tag[]>>('GET', `/vaults/${vaultId}/tags`);
  }

  createTag(vaultId: string, body: { name: string; color?: string; parent_id?: string }) {
    return this.req<ApiResponse<Tag>>('POST', `/vaults/${vaultId}/tags`, body);
  }

  updateTag(vaultId: string, tagId: string, body: { name?: string; color?: string; parent_id?: string }) {
    return this.req<ApiResponse<Tag>>('PATCH', `/vaults/${vaultId}/tags/${tagId}`, body);
  }

  deleteTag(vaultId: string, tagId: string) {
    return this.req<ApiResponse<{ id: string }>>('DELETE', `/vaults/${vaultId}/tags/${tagId}`);
  }

  attachTags(vaultId: string, itemId: string, tagIds: string[]) {
    return this.req<ApiResponse<{ item_id: string; tag_ids: string[] }>>('POST', `/vaults/${vaultId}/tags/attach`, { item_id: itemId, tag_ids: tagIds });
  }

  detachTags(vaultId: string, itemId: string, tagIds: string[]) {
    return this.req<ApiResponse<{ item_id: string; tag_ids: string[] }>>('POST', `/vaults/${vaultId}/tags/detach`, { item_id: itemId, tag_ids: tagIds });
  }

  // ── Sections ─────────────────────────────────────────────────────────────────

  listSections(vaultId: string) {
    return this.req<ApiResponse<Section[]>>('GET', `/vaults/${vaultId}/sections`);
  }

  createSection(vaultId: string, body: { name: string; description?: string; position?: number }) {
    return this.req<ApiResponse<Section>>('POST', `/vaults/${vaultId}/sections`, body);
  }

  updateSection(vaultId: string, sectionId: string, body: { name?: string; description?: string; position?: number }) {
    return this.req<ApiResponse<Section>>('PATCH', `/vaults/${vaultId}/sections/${sectionId}`, body);
  }

  deleteSection(vaultId: string, sectionId: string) {
    return this.req<ApiResponse<{ id: string }>>('DELETE', `/vaults/${vaultId}/sections/${sectionId}`);
  }

  // ── Relations ────────────────────────────────────────────────────────────────

  listRelations(vaultId: string, type?: string) {
    const qs = type ? `?type=${encodeURIComponent(type)}` : '';
    return this.req<ApiResponse<Relation[]>>('GET', `/vaults/${vaultId}/relations${qs}`);
  }

  createRelation(vaultId: string, body: { publication_id: string; related_publication_id: string; relation_type?: RelationType }) {
    return this.req<ApiResponse<Relation>>('POST', `/vaults/${vaultId}/relations`, body);
  }

  updateRelation(vaultId: string, relationId: string, body: { relation_type: RelationType }) {
    return this.req<ApiResponse<Relation>>('PATCH', `/vaults/${vaultId}/relations/${relationId}`, body);
  }

  deleteRelation(vaultId: string, relationId: string) {
    return this.req<ApiResponse<{ id: string }>>('DELETE', `/vaults/${vaultId}/relations/${relationId}`);
  }

  // ── Inbox ────────────────────────────────────────────────────────────────────
  // Account-scoped, not vault-scoped -- an inbox item has no vault until accept()
  // files it into one, unlike every other resource above.

  listInbox(params: { page?: number; limit?: number } = {}) {
    const q = new URLSearchParams();
    if (params.page !== undefined) q.set('page', String(params.page));
    if (params.limit !== undefined) q.set('per_page', String(params.limit));
    const qs = q.toString() ? `?${q}` : '';
    return this.req<ApiResponse<InboxItem[]>>('GET', `/inbox${qs}`);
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
      'POST', `/inbox/${itemId}/accept`, { vault_id: vaultId, tag_ids: tagIds },
    );
  }

  rejectInboxItem(itemId: string) {
    return this.req<ApiResponse<{ id: string }>>('POST', `/inbox/${itemId}/reject`);
  }

  mergeInboxItem(itemId: string) {
    return this.req<ApiResponse<{ id: string; filed_publication_id: string }>>('POST', `/inbox/${itemId}/merge`);
  }

  postponeInboxItem(itemId: string) {
    return this.req<ApiResponse<{ id: string; sort_order: number }>>('POST', `/inbox/${itemId}/postpone`);
  }

  deleteInboxItem(itemId: string) {
    return this.req<ApiResponse<{ id: string }>>('DELETE', `/inbox/${itemId}`);
  }

  // ── Import ───────────────────────────────────────────────────────────────────

  importDoi(vaultId: string, doi: string, tagIds: string[] = []) {
    return this.req<ApiResponse<{ item: Item }>>('POST', `/vaults/${vaultId}/import/doi`, { doi, tag_ids: tagIds });
  }

  importBibtex(vaultId: string, bibtex: string, tagIds: string[] = []) {
    return this.req<ApiResponse<BibTeXImportResult>>('POST', `/vaults/${vaultId}/import/bibtex`, { bibtex, tag_ids: tagIds });
  }

  importUrl(vaultId: string, url: string, tagIds: string[] = []) {
    return this.req<ApiResponse<{ item: Item }>>('POST', `/vaults/${vaultId}/import/url`, { url, tag_ids: tagIds });
  }

  // ── Export ───────────────────────────────────────────────────────────────────

  exportVault(vaultId: string, format: 'json' | 'bibtex' = 'json') {
    return this.reqText('GET', `/vaults/${vaultId}/export?format=${format}`);
  }

  // ── Audit ────────────────────────────────────────────────────────────────────

  getAudit(vaultId: string, params: { since?: string; until?: string; limit?: number; page?: number } = {}) {
    const q = new URLSearchParams();
    if (params.since) q.set('since', params.since);
    if (params.until) q.set('until', params.until);
    if (params.limit !== undefined) q.set('per_page', String(params.limit));
    if (params.page !== undefined) q.set('page', String(params.page));
    const qs = q.toString() ? `?${q}` : '';
    return this.req<ApiResponse<AuditEntry[]>>('GET', `/vaults/${vaultId}/audit${qs}`);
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
      `/semantic-scholar/${kind}`,
      { paper_id: paperId, ...(limit !== undefined ? { limit } : {}) },
    );
  }

  createItemPdfUploadSession(vaultId: string, itemId: string): Promise<ApiResponse<PdfUploadSession>> {
    return this.req<ApiResponse<PdfUploadSession>>(
      'POST',
      `/vaults/${encodeURIComponent(vaultId)}/items/${encodeURIComponent(itemId)}/pdf/session`,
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
      `/vaults/${encodeURIComponent(vaultId)}/items/${encodeURIComponent(itemId)}/pdf/complete`,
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
    if (err instanceof RefHubError) {
      process.stderr.write(
        JSON.stringify({
          error: {
            code: err.code,
            message: err.message,
            request_id: err.request_id,
            ...(err.retry_after_seconds !== undefined ? { retry_after_seconds: err.retry_after_seconds } : {}),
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
