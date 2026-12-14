// src/commands/import.ts
import { readFileSync } from 'fs';
import type { Command } from 'commander';
import { RefHubClient, UsageError, action } from '../client.js';
import { format } from '../format.js';

function parseTags(tagsCsv?: string): string[] {
  if (!tagsCsv) return [];
  return tagsCsv.split(',').map((t) => t.trim());
}

export async function handleImportDoi(
  client: RefHubClient,
  vaultId: string,
  doi: string,
  tagsCsv: string | undefined,
  tableMode: boolean,
): Promise<void> {
  const result = await client.importDoi(vaultId, doi, parseTags(tagsCsv));
  format(result, tableMode);
}

export async function handleImportBibtex(
  client: RefHubClient,
  vaultId: string,
  bibtex: string,
  tagsCsv: string | undefined,
  tableMode: boolean,
): Promise<void> {
  const result = await client.importBibtex(vaultId, bibtex, parseTags(tagsCsv));
  format(result, tableMode);
}

export async function handleImportUrl(
  client: RefHubClient,
  vaultId: string,
  url: string,
  tagsCsv: string | undefined,
  tableMode: boolean,
  title?: string,
): Promise<void> {
  const result = await client.importUrl(vaultId, url, parseTags(tagsCsv), title);
  format(result, tableMode);
}

export function registerImport(program: Command): void {
  const imp = program.command('import').description('Import references into a vault');

  imp
    .command('doi')
    .description('Import a reference by DOI')
    .requiredOption('--vault <id>')
    .requiredOption('--doi <doi>')
    .option('--tags <ids>', 'comma-separated tag IDs to attach')
    .action(action(async ({ opts, g, getClient }) => {
      const client = getClient();
      await handleImportDoi(client, opts.vault, opts.doi, opts.tags, g.table ?? false);
    }));

  imp
    .command('bibtex')
    .description('Import references from a BibTeX string or file')
    .requiredOption('--vault <id>')
    .option('--bibtex <string>', 'inline BibTeX string')
    .option('--file <path>', 'path to .bib file')
    .option('--tags <ids>', 'comma-separated tag IDs to attach')
    .action(action(async ({ opts, g, getClient }) => {
      if (!opts.bibtex && !opts.file) {
        throw new UsageError('missing_input', 'Provide --bibtex <string> or --file <path>.');
      }
      if (opts.bibtex && opts.file) {
        throw new UsageError('conflicting_input', 'Pass --bibtex <string> or --file <path>, not both.');
      }
      let bibtex: string;
      try {
        bibtex = opts.file ? readFileSync(opts.file, 'utf8') : opts.bibtex as string;
      } catch (e) {
        throw new UsageError('file_read_error', `Cannot read file: ${String(e)}`);
      }
      const client = getClient();
      await handleImportBibtex(client, opts.vault, bibtex, opts.tags, g.table ?? false);
    }));

  imp
    .command('url')
    .description('Import a reference from a URL (the page is not fetched: pass --title, or the item is titled with its host name)')
    .requiredOption('--vault <id>')
    .requiredOption('--url <url>')
    .option('--title <title>', "the item's title (default: the URL's host name)")
    .option('--tags <ids>', 'comma-separated tag IDs to attach')
    .action(action(async ({ opts, g, getClient }) => {
      const client = getClient();
      await handleImportUrl(client, opts.vault, opts.url, opts.tags, g.table ?? false, opts.title);
    }));
}
