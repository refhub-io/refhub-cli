// src/commands/tags.ts
import type { Command } from 'commander';
import { RefHubClient, UsageError, action } from '../client.js';
import { collectOption } from './items.js';
import { format } from '../format.js';

export async function handleTagsList(client: RefHubClient, vaultId: string, tableMode: boolean): Promise<void> {
  const result = await client.listTags(vaultId);
  format(result, tableMode, ['id', 'name', 'color', 'parent_id']);
}

export async function handleTagCreate(
  client: RefHubClient,
  vaultId: string,
  opts: { name: string; color?: string; parent?: string },
  tableMode: boolean,
): Promise<void> {
  const body: { name: string; color?: string; parent_id?: string } = { name: opts.name };
  if (opts.color) body.color = opts.color;
  if (opts.parent) body.parent_id = opts.parent;
  const result = await client.createTag(vaultId, body);
  format(result, tableMode);
}

export async function handleTagUpdate(
  client: RefHubClient,
  vaultId: string,
  tagId: string,
  opts: { name?: string; color?: string; parent?: string },
  tableMode: boolean,
): Promise<void> {
  const body: { name?: string; color?: string; parent_id?: string } = {};
  if (opts.name) body.name = opts.name;
  if (opts.color) body.color = opts.color;
  if (opts.parent) body.parent_id = opts.parent;
  const result = await client.updateTag(vaultId, tagId, body);
  format(result, tableMode);
}

export async function handleTagDelete(client: RefHubClient, vaultId: string, tagId: string): Promise<void> {
  const result = await client.deleteTag(vaultId, tagId);
  format(result, false);
}

export async function handleTagAttach(client: RefHubClient, vaultId: string, itemId: string, tagsCsv: string): Promise<void> {
  const tagIds = tagsCsv.split(',').map((t) => t.trim());
  const result = await client.attachTags(vaultId, itemId, tagIds);
  format(result, false);
}

export async function handleTagDetach(client: RefHubClient, vaultId: string, itemId: string, tagsCsv: string): Promise<void> {
  const tagIds = tagsCsv.split(',').map((t) => t.trim());
  const result = await client.detachTags(vaultId, itemId, tagIds);
  format(result, false);
}

const csv = (value: string | undefined) => (value ?? '').split(',').map((t) => t.trim()).filter(Boolean);

/** tags apply: add and remove tags on up to 50 papers in one go, all or nothing (API 3.22.0+). */
export async function handleTagApply(
  client: RefHubClient,
  vaultId: string,
  opts: { items: string; add?: string; addName?: string[]; remove?: string },
  tableMode: boolean,
): Promise<void> {
  const add = csv(opts.add), names = (opts.addName ?? []).map((n) => n.trim()).filter(Boolean), remove = csv(opts.remove);
  if (add.length + names.length + remove.length === 0) {
    throw new UsageError('invalid_options', 'Give tags to add (--add, --add-name) or to remove (--remove).');
  }
  const result = await client.applyTags(vaultId, {
    item_ids: csv(opts.items),
    ...(add.length ? { add } : {}),
    ...(names.length ? { add_names: names } : {}),
    ...(remove.length ? { remove } : {}),
  });
  format(result, tableMode);
}

export function registerTags(program: Command): void {
  const tags = program.command('tags').description('Manage vault tags');

  tags
    .command('list')
    .description('List tags in a vault')
    .requiredOption('--vault <id>')
    .action(action(async ({ opts, g, getClient }) => {
      const client = getClient();
      await handleTagsList(client, opts.vault, g.table ?? false);
    }));

  tags
    .command('create')
    .description('Create a tag')
    .requiredOption('--vault <id>')
    .requiredOption('--name <name>')
    .option('--color <color>')
    .option('--parent <tagId>', 'parent tag ID')
    .action(action(async ({ opts, g, getClient }) => {
      const client = getClient();
      await handleTagCreate(client, opts.vault, { name: opts.name, color: opts.color, parent: opts.parent }, g.table ?? false);
    }));

  tags
    .command('update')
    .argument('<tagId>')
    .description('Update a tag')
    .requiredOption('--vault <id>')
    .option('--name <name>')
    .option('--color <color>')
    .option('--parent <tagId>')
    .action(action(async ({ args: [tagId], opts, g, getClient }) => {
      const client = getClient();
      await handleTagUpdate(client, opts.vault, tagId, { name: opts.name, color: opts.color, parent: opts.parent }, g.table ?? false);
    }));

  tags
    .command('delete')
    .argument('<tagId>')
    .description('Delete a tag')
    .requiredOption('--vault <id>')
    .action(action(async ({ args: [tagId], opts, g, getClient }) => {
      const client = getClient();
      await handleTagDelete(client, opts.vault, tagId);
    }));

  tags
    .command('attach')
    .description('Attach tags to an item (idempotent)')
    .requiredOption('--vault <id>')
    .requiredOption('--item <itemId>')
    .requiredOption('--tags <ids>', 'comma-separated tag IDs')
    .action(action(async ({ opts, g, getClient }) => {
      const client = getClient();
      await handleTagAttach(client, opts.vault, opts.item, opts.tags);
    }));

  tags
    .command('detach')
    .description('Detach tags from an item')
    .requiredOption('--vault <id>')
    .requiredOption('--item <itemId>')
    .requiredOption('--tags <ids>', 'comma-separated tag IDs')
    .action(action(async ({ opts, g, getClient }) => {
      const client = getClient();
      await handleTagDetach(client, opts.vault, opts.item, opts.tags);
    }));

  tags
    .command('apply')
    .description('Add and remove tags on up to 50 items in one go, all or nothing; a tag named with --add-name is created if the vault lacks it')
    .requiredOption('--vault <id>')
    .requiredOption('--items <ids>', 'comma-separated item IDs (1 to 50)')
    .option('--add <ids>', 'comma-separated tag IDs to add')
    .option('--add-name <name>', 'a tag to add by name, matched in any case; repeat for each', collectOption)
    .option('--remove <ids>', 'comma-separated tag IDs to remove')
    .action(action(async ({ opts, g, getClient }) => {
      const client = getClient();
      await handleTagApply(client, opts.vault, { items: opts.items, add: opts.add, addName: opts.addName, remove: opts.remove }, g.table ?? false);
    }));
}
