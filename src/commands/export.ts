// src/commands/export.ts
import type { Command } from 'commander';
import { RefHubClient, UsageError, action } from '../client.js';

export async function handleExport(
  client: RefHubClient,
  vaultId: string,
  outputFormat: 'json' | 'bibtex',
): Promise<void> {
  const raw = await client.exportVault(vaultId, outputFormat);
  process.stdout.write(raw + '\n');
}

export function registerExport(program: Command): void {
  program
    .command('export')
    .description('Export a vault as JSON or BibTeX')
    .requiredOption('--vault <id>')
    .option('--format <format>', 'json|bibtex', 'json')
    .action(action(async ({ opts, g, getClient }) => {
      const client = getClient();
      if (opts.format !== 'json' && opts.format !== 'bibtex') {
        throw new UsageError('invalid_format', `Unknown format '${opts.format}'. Use json or bibtex.`);
      }
      const fmt = opts.format as 'json' | 'bibtex';
      await handleExport(client, opts.vault, fmt);
    }));
}
