// Sample calls for every method of the client (src/client.ts), for the API drift check
// (scripts/route-drift.mjs): each is run against a fake fetch, and every request it would send is
// checked against the API's OpenAPI description. Bodies carry every field the method can send, so a
// field the API drops or renames shows up. A test fails when a client method has no entry here.
const V = '11111111-1111-4111-8111-111111111111';
const I = '22222222-2222-4222-8222-222222222222';
const I2 = '33333333-3333-4333-8333-333333333333';
const T = '44444444-4444-4444-8444-444444444444';
const S = '55555555-5555-4555-8555-555555555555';
const R = '66666666-6666-4666-8666-666666666666';
const SH = '77777777-7777-4777-8777-777777777777';
const X = '88888888-8888-4888-8888-888888888888';
const DOI = '10.1145/3313831.3376238';
const paper = { title: 'T', authors: ['Smith, John'], year: 2020, doi: DOI, url: 'https://x.org', tag_ids: [T], notes: 'n', pdf_url: 'https://x.org/p.pdf' };

/** method name → the argument lists to call it with (one per variant). */
export const CALLS = {
  listVaults: [[]],
  getVault: [[V]],
  createVault: [[{ name: 'v', description: 'd', color: '#336699', visibility: 'private', category: 'hci', abstract: 'a' }]],
  updateVault: [[V, { name: 'v', description: 'd', color: '#336699', category: 'hci', abstract: 'a' }]],
  deleteVault: [[V]],
  archiveVault: [[V]],
  setVaultVisibility: [[V, { visibility: 'public', public_slug: 'my-vault' }], [V, { visibility: 'private' }]],
  listShares: [[V]],
  addShare: [[V, { email: 'a@b.co', role: 'viewer', name: 'A' }]],
  updateShare: [[V, SH, { role: 'editor' }]],
  removeShare: [[V, SH]],
  listItems: [[V, { page: 2, limit: 50 }], [V]],
  getItem: [[V, I]],
  addItems: [[V, [paper]]],
  updateItem: [[V, I, { ...paper, section_id: S, section_position: 1, featured: true, featured_note: 'start here' }], [V, I, { section_id: null, featured: false, featured_note: null }]],
  deleteItem: [[V, I]],
  upsertItems: [[V, [{ title: 'T', doi: DOI, authors: ['A'], year: 2020, journal: 'J', url: 'https://x', abstract: 'a', pdf_url: 'https://x.pdf', publication_type: 'article' }], 'idem-key']],
  previewImport: [[V, [{ title: 'T', doi: DOI }]]],
  searchItems: [[V, { q: 'attention', author: 'smith', year: 2020, doi: DOI, tag_id: T, page: 1, limit: 20 }]],
  searchLibrary: [[{ q: 'attention', author: 'smith', year: 2020, doi: DOI, tag_id: T, limit: 20, cursor: 'eyJrIjoiMSIsImlkIjoiMiJ9' }], [{}]],
  getStats: [[V]],
  getChanges: [[V, '2026-01-01T00:00:00Z']],
  listTags: [[V]],
  createTag: [[V, { name: 't', color: '#ff0000', parent_id: T }]],
  updateTag: [[V, T, { name: 't', color: '#ff0000', parent_id: T }]],
  deleteTag: [[V, T]],
  attachTags: [[V, I, [T]]],
  detachTags: [[V, I, [T]]],
  applyTags: [[V, { item_ids: [I, I2], add: [T], add_names: ['user study'], remove: [T] }]],
  listSections: [[V]],
  createSection: [[V, { name: 's', description: 'd', position: 0 }]],
  updateSection: [[V, S, { name: 's', description: 'd', position: 2 }]],
  deleteSection: [[V, S]],
  arrangeSections: [[V, { sections: [{ section_id: S, name: 's', description: 'd', item_ids: [I] }, { name: 'new' }], remove_section_ids: [S] }], [V, { remove_section_ids: [S] }]],
  listRelations: [[V, 'cites'], [V]],
  createRelation: [[V, { publication_id: I, related_publication_id: I2, relation_type: 'cites' }]],
  updateRelation: [[V, R, { relation_type: 'extends' }]],
  deleteRelation: [[V, R]],
  listInbox: [[{ page: 1, limit: 50 }]],
  captureInboxDoi: [[DOI]],
  captureInboxBibtex: [['@article{k, title={T}, year={2020}}']],
  captureInboxManual: [['A title']],
  acceptInboxItem: [[X, V, [T]]],
  rejectInboxItem: [[X]],
  mergeInboxItem: [[X]],
  postponeInboxItem: [[X]],
  deleteInboxItem: [[X]],
  importDoi: [[V, DOI, [T]]],
  importBibtex: [[V, '@article{k, title={T}}', [T]]],
  importUrl: [[V, 'https://example.org/p', [T], 'A title']],
  exportVault: [[V, 'json'], [V, 'bibtex']],
  getAudit: [[V, { since: '2026-01-01', until: '2027-01-01', limit: 10, page: 1 }]],
  doiMetadata: [[DOI]],
  semanticScholarLookup: [[{ doi: DOI }], [{ title: 'A title' }]],
  semanticScholarSearch: [['attention', 5]],
  semanticScholarPaperList: ['recommendations', 'related', 'references', 'citations', 'cited-by'].map((kind) => [kind, `DOI:${DOI}`, 10]),
  createItemPdfUploadSession: [[V, I]],
  completeItemPdfUpload: [[V, I, { file_id: 'f1', web_view_link: 'https://drive/f1', source_url: 'https://x.pdf' }]],
  uploadItemPdf: [[V, I, Buffer.from('%PDF-1.4')]],
  downloadItemPdf: [[V, I]],
};
