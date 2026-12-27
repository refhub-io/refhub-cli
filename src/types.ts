import type { Tables as Row } from './generated/database.js';

/** The relation types the API accepts, in the order help text lists them (refhub-io/.netlify#48). */
export const RELATION_TYPES = ['cites', 'extends', 'builds_on', 'contradicts', 'reviews', 'related'] as const;

export type RelationType = (typeof RELATION_TYPES)[number];

/**
 * The API's records are database rows, so they're typed from refhub.io's generated database types
 * (src/generated/database.ts, a copy CI keeps in step: refhub-io/refhub.io#267). Each picks the
 * columns the API selects (its *_SELECT constants in refhub-io/.netlify), plus what it adds.
 */

/** VAULT_SELECT, plus the API's paper count. */
export type Vault = Pick<Row<'vaults'>,
  'id' | 'user_id' | 'name' | 'description' | 'color' | 'public_slug' | 'category' | 'abstract'
  | 'created_at' | 'updated_at' | 'visibility' | 'archived_at'> & {
  item_count: number;
};

/** The bibliographic columns (PUBLICATION_FIELDS). */
type PaperColumns =
  | 'title' | 'authors' | 'year' | 'journal' | 'volume' | 'issue' | 'pages' | 'doi' | 'url' | 'abstract'
  | 'pdf_url' | 'bibtex_key' | 'publication_type' | 'notes' | 'booktitle' | 'chapter' | 'edition' | 'editor'
  | 'howpublished' | 'institution' | 'number' | 'organization' | 'publisher' | 'school' | 'series' | 'type'
  | 'eid' | 'isbn' | 'issn' | 'keywords' | 'reading_state' | 'important';

/** A vault's paper: VAULT_PUBLICATION_SELECT, plus its tags and, where the API adds it, the Drive PDF link. */
export type Item = Pick<Row<'vault_publications'>,
  | 'id' | 'vault_id' | 'original_publication_id' | 'created_by' | 'version' | 'created_at' | 'updated_at'
  | 'section_id' | 'section_position' | 'featured' | 'featured_note' | PaperColumns> & {
  tag_ids: string[];
  drive_pdf_url?: string | null;
};

/** One paper from GET /search (all papers the key can read): its fields, the vaults holding a copy, and each copy's id. */
export type LibraryEntry = Pick<Row<'publications'>, 'id' | 'created_at' | 'updated_at' | PaperColumns> & {
  is_library_record: boolean;
  vaults: { id: string; name: string }[];
  copies: { id: string; vault_id: string }[];
  tag_ids: string[];
  relation_count: number;
};

/** GET /search's meta: the total, the next page's cursor, and which vaults a limited key searched. */
export interface LibrarySearchMeta {
  request_id?: string;
  total: number;
  per_page: number;
  next_cursor: string | null;
  scope: { vaults: 'all' } | { vault_ids: string[]; note: string };
}

/** POST /tags/apply's answer: what changed. */
export interface TagApplyResult {
  item_ids: string[];
  added_tag_ids: string[];
  removed_tag_ids: string[];
  created: { id: string; name: string }[];
  links_added: number;
  links_removed: number;
}

/** POST /sections/arrange's body: sections in their new order, and sections to remove. */
export interface SectionArrangement {
  sections?: { section_id?: string; name: string; description?: string | null; item_ids?: string[] }[];
  remove_section_ids?: string[];
}

/** POST /sections/arrange's answer. */
export interface SectionArrangeResult {
  section_ids: string[];
  placed: number;
  emptied: number;
  removed: number;
}

/** SECTION_SELECT. */
export type Section = Pick<Row<'vault_sections'>, 'id' | 'vault_id' | 'name' | 'description' | 'position' | 'created_at' | 'updated_at'>;

/** TAG_SELECT: tags carry no vault id or update time. */
export type Tag = Pick<Row<'tags'>, 'id' | 'name' | 'color' | 'parent_id' | 'depth' | 'created_at'>;

/** RELATION_SELECT: a relation belongs to its papers, not to a vault, and isn't updated in place. */
export type Relation = Omit<Pick<Row<'publication_relations'>,
  'id' | 'publication_id' | 'related_publication_id' | 'relation_type' | 'created_at' | 'created_by'>, 'relation_type'> & {
  relation_type: RelationType;
};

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

/** POST /vaults/:id/import/bibtex: what was created, the entries that failed, and the BibTeX fields refhub can't store. */
export interface BibTeXImportResult {
  created: Item[];
  /** Entries already in the vault (or earlier in the file), not imported again; API 2.18.0+. */
  duplicates?: { bibtex_key: string | null; title: string; doi: string | null; item_id: string }[];
  errors: { title: string | null; error: string }[];
  skipped_fields: { bibtex_key: string | null; title: string | null; fields: string[] }[];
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

/** INBOX_ITEM_SELECT; status and source_type are text columns holding these values. */
export type InboxItem = Omit<Pick<Row<'inbox_items'>,
  | 'id' | 'status' | 'source_type' | 'source_ref' | 'parsed_fields' | 'suggested_vault_id' | 'suggested_tag_ids'
  | 'duplicate_of_publication_id' | 'filed_publication_id' | 'sort_order' | 'created_at' | 'updated_at'>,
  'status' | 'source_type' | 'parsed_fields'> & {
  status: InboxItemStatus;
  source_type: InboxSourceType;
  parsed_fields: Record<string, unknown>;
};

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
