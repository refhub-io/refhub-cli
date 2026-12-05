// src/commands/pdf.ts
import { readFileSync } from 'fs';
import { createWriteStream, existsSync } from 'node:fs';
import { rename, rm, stat } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import type { Command } from 'commander';
import { RefHubClient, UsageError, action } from '../client.js';
import { format } from '../format.js';

export async function handlePdfUpload(
  client: RefHubClient,
  vaultId: string,
  itemId: string,
  filePath: string,
  tableMode: boolean,
): Promise<void> {
  let pdfBuffer: Buffer;
  try {
    pdfBuffer = readFileSync(filePath);
  } catch (e) {
    throw new UsageError('file_read_error', `Cannot read file: ${String(e)}`);
  }
  const result = await client.uploadItemPdf(vaultId, itemId, pdfBuffer);
  format(result, tableMode);
}

/**
 * Downloads the item's PDF from your Google Drive to `output`. It's written to a temporary file
 * next to it and renamed when complete, so a failed download leaves no partial file; an existing
 * file is only replaced with --force.
 */
export async function handlePdfDownload(
  client: RefHubClient,
  vaultId: string,
  itemId: string,
  output: string,
  force: boolean,
  tableMode: boolean,
): Promise<void> {
  if (existsSync(output) && !force) {
    throw new UsageError('output_exists', `${output} already exists; pass --force to replace it`);
  }
  const download = await client.downloadItemPdf(vaultId, itemId);
  const partial = join(dirname(output), `.${basename(output)}.${process.pid}.part`);
  try {
    await pipeline(Readable.fromWeb(download.body as NodeReadableStream<Uint8Array>), createWriteStream(partial));
    await rename(partial, output);
  } catch (e) {
    await rm(partial, { force: true });
    throw e;
  }
  const { size } = await stat(output);
  format({ data: { path: output, bytes: size, filename: download.filename } }, tableMode);
}

export function registerPdf(program: Command): void {
  const pdf = program.command('pdf').description('Upload a vault item\'s PDF to Google Drive, or download it');

  pdf
    .command('upload')
    .description('Upload a PDF file and link it to a vault item')
    .requiredOption('--vault <id>', 'vault ID')
    .requiredOption('--item <id>', 'vault item ID')
    .requiredOption('--file <path>', 'path to PDF file')
    .action(action(async ({ opts, g, getClient }) => {
      const client = getClient();
      await handlePdfUpload(client, opts.vault, opts.item, opts.file, g.table ?? false);
    }));

  pdf
    .command('download')
    .description('Download a vault item\'s PDF from your Google Drive')
    .requiredOption('--vault <id>', 'vault ID')
    .requiredOption('--item <id>', 'vault item ID')
    .requiredOption('--output <path>', 'where to save the PDF')
    .option('--force', 'replace the file at --output if it exists')
    .action(action(async ({ opts, g, getClient }) => {
      const client = getClient();
      await handlePdfDownload(client, opts.vault, opts.item, opts.output, opts.force ?? false, g.table ?? false);
    }));
}
