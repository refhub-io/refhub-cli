/** The relation types the API accepts, in the order help text lists them (refhub-io/.netlify#48). */
export const RELATION_TYPES = ['cites', 'extends', 'builds_on', 'contradicts', 'reviews', 'related'] as const;

export type RelationType = (typeof RELATION_TYPES)[number];

export interface Vault {
  id: string;
  name: string;
  description?: string;
  color?: string;
  visibility: 'private' | 'protected' | 'public';
  category?: string;
  abstract?: string;
  public_slug?: string;
  item_count: number;
  created_at: string;
  updated_at: string;
  /** Set once, permanently, when the vault is archived. No unarchive path exists. */
  archived_at: string | null;
}

export interface Item {
  id: string;
  vault_id: string;
  original_publication_id: string;
  title: string;
  authors?: string[];
  year?: number;
  doi?: string;
  url?: string;
  bibtex_key?: string;
  abstract?: string;
  notes?: string;
  pdf_url?: string;
  drive_pdf_url?: string | null;
  tag_ids: string[];
  section_id?: string | null;
  section_position?: number;
  featured?: boolean;
  featured_note?: string | null;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface Section {
  id: string;
  vault_id: string;
  name: string;
  description?: string | null;
  position: number;
  created_at: string;
  updated_at: string;
}

/** As the API returns it: tags carry no vault id or update time. */
export interface Tag {
  id: string;
  name: string;
  color?: string;
  parent_id?: string | null;
  depth?: number;
  created_at: string;
}

/** As the API returns it: a relation belongs to its papers, not to a vault, and isn't updated in place. */
export interface Relation {
  id: string;
  publication_id: string;
  related_publication_id: string;
  relation_type: RelationType;
  created_at: string;
  created_by?: string | null;
}

export interface Share {
  id: string;
  vault_id: string;
  email: string;
  role: 'viewer' | 'editor';
  name?: string;
  created_at: string;
}

export interface VaultDetail extends Vault {
  items: Item[];
  tags: Tag[];
  relations: Relation[];
}

export interface VaultStats {
  item_count: number;
  tag_count: number;
  relation_count: number;
  last_updated: string;
}

export interface UpsertResult {
  created: Item[];
  updated: Item[];
  errors: Array<{ item: unknown; error: string }>;
}

export interface PreviewResult {
  would_create: Item[];
  would_update: Item[];
  invalid: Array<{ item: unknown; error: string }>;
}

export interface BibTeXImportResult {
  created: Item[];
  skipped: string[];
}

export interface AuditEntry {
  id: string;
  vault_id?: string;
  action: string;
  entity_type: string;
  entity_id: string;
  actor_id: string;
  metadata?: Record<string, unknown>;
  created_at: string;
}

export type InboxSourceType = 'doi' | 'bibtex' | 'manual';
export type InboxItemStatus = 'pending' | 'accepted' | 'rejected' | 'merged';

export interface InboxItem {
  id: string;
  status: InboxItemStatus;
  source_type: InboxSourceType;
  source_ref: string;
  parsed_fields: Record<string, unknown>;
  suggested_vault_id: string | null;
  suggested_tag_ids: string[] | null;
  duplicate_of_publication_id: string | null;
  filed_publication_id: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface ApiResponse<T> {
  data: T;
}


export interface SemanticScholarAuthor {
  author_id?: string | null;
  name?: string | null;
}

export interface SemanticScholarPaper {
  paper_id: string | null;
  external_ids?: Record<string, string>;
  title?: string | null;
  abstract?: string | null;
  year?: number | null;
  venue?: string | null;
  url?: string | null;
  citation_count?: number | null;
  open_access_pdf_url?: string | null;
  authors?: SemanticScholarAuthor[];
}

export interface SemanticScholarDoiMetadata {
  title: string;
  authors: string[];
  year?: number;
  journal?: string;
  doi: string;
  url: string;
  abstract?: string;
  type: string;
}
