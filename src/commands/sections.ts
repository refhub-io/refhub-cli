// src/commands/sections.ts
import type { Command } from 'commander';
import { readFileSync } from 'fs';
import { RefHubClient, UsageError, action } from '../client.js';
import { format } from '../format.js';
import { parseWholeNumber } from '../options.js';

export async function handleSectionsList(client: RefHubClient, vaultId: string, tableMode: boolean): Promise<void> {
  const result = await client.listSections(vaultId);
  format(result, tableMode, ['id', 'name', 'description', 'position']);
}

export async function handleSectionCreate(
  client: RefHubClient,
  vaultId: string,
  opts: { name: string; description?: string; position?: number },
  tableMode: boolean,
): Promise<void> {
  const body: { name: string; description?: string; position?: number } = { name: opts.name };
  if (opts.description !== undefined) body.description = opts.description;
  if (opts.position !== undefined) body.position = opts.position;
  const result = await client.createSection(vaultId, body);
  format(result, tableMode);
}

export async function handleSectionUpdate(
  client: RefHubClient,
  vaultId: string,
  sectionId: string,
  opts: { name?: string; description?: string; position?: number },
  tableMode: boolean,
): Promise<void> {
  const body: { name?: string; description?: string; position?: number } = {};
  if (opts.name !== undefined) body.name = opts.name;
  if (opts.description !== undefined) body.description = opts.description;
  if (opts.position !== undefined) body.position = opts.position;
  const result = await client.updateSection(vaultId, sectionId, body);
  format(result, tableMode);
}

export async function handleSectionDelete(client: RefHubClient, vaultId: string, sectionId: string): Promise<void> {
  const result = await client.deleteSection(vaultId, sectionId);
  format(result, false);
}

/**
 * sections arrange: the owner's sections in one go, from a JSON file
 * { sections?: [{ section_id?, name, description?, item_ids? }], remove_section_ids?: [...] } (API 3.22.0+).
 */
export async function handleSectionsArrange(client: RefHubClient, vaultId: string, filePath: string, tableMode: boolean): Promise<void> {
  const parsed = JSON.parse(readFileSync(filePath, 'utf8')) as unknown;
  const arrangement = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null;
  const sectionsOk = arrangement && (arrangement.sections === undefined || Array.isArray(arrangement.sections));
  const removeOk = arrangement && (arrangement.remove_section_ids === undefined || Array.isArray(arrangement.remove_section_ids));
  if (!arrangement || !sectionsOk || !removeOk || (arrangement.sections === undefined && arrangement.remove_section_ids === undefined)) {
    throw new UsageError('invalid_file', 'The file must be a JSON object with "sections" (a list) and/or "remove_section_ids" (a list).');
  }
  const result = await client.arrangeSections(vaultId, arrangement as never);
  format(result, tableMode);
}

export function registerSections(program: Command): void {
  const sections = program.command('sections').description('Manage curated vault sections (owner-only writes)');

  sections
    .command('list')
    .description('List sections in a vault')
    .requiredOption('--vault <id>')
    .action(action(async ({ opts, g, getClient }) => {
      const client = getClient();
      await handleSectionsList(client, opts.vault, g.table ?? false);
    }));

  sections
    .command('create')
    .description('Create a section (owner-only)')
    .requiredOption('--vault <id>')
    .requiredOption('--name <name>')
    .option('--description <text>')
    .option('--position <n>', 'sort position, defaults to 0', parseWholeNumber)
    .action(action(async ({ opts, g, getClient }) => {
      const client = getClient();
      await handleSectionCreate(client, opts.vault, { name: opts.name, description: opts.description, position: opts.position }, g.table ?? false);
    }));

  sections
    .command('update')
    .argument('<sectionId>')
    .description('Update a section (owner-only)')
    .requiredOption('--vault <id>')
    .option('--name <name>')
    .option('--description <text>')
    .option('--position <n>', '', parseWholeNumber)
    .action(action(async ({ args: [sectionId], opts, g, getClient }) => {
      const client = getClient();
      await handleSectionUpdate(client, opts.vault, sectionId, { name: opts.name, description: opts.description, position: opts.position }, g.table ?? false);
    }));

  sections
    .command('delete')
    .argument('<sectionId>')
    .description('Delete a section (owner-only) — items in it are unfiled, not deleted')
    .requiredOption('--vault <id>')
    .action(action(async ({ args: [sectionId], opts, g, getClient }) => {
      const client = getClient();
      await handleSectionDelete(client, opts.vault, sectionId);
    }));

  sections
    .command('arrange')
    .description('Arrange sections in one go (owner-only), all or nothing: make, rename, order and fill them, and remove some')
    .requiredOption('--vault <id>')
    .requiredOption('--file <path>', 'JSON: { "sections": [{ "section_id"?, "name", "description"?, "item_ids"? }], "remove_section_ids"?: [...] }')
    .action(action(async ({ opts, g, getClient }) => {
      const client = getClient();
      await handleSectionsArrange(client, opts.vault, opts.file, g.table ?? false);
    }));
}
