// src/format.ts
import Table from 'cli-table3';
import chalk from 'chalk';

export function format(response: unknown, tableMode: boolean, columns?: string[]): void {
  if (!tableMode) {
    process.stdout.write(JSON.stringify(response, null, 2) + '\n');
    return;
  }

  const data = (response as { data?: unknown })?.data;

  // One record: a key/value table, one row per field.
  if (data !== null && typeof data === 'object' && !Array.isArray(data)) {
    const table = new Table();
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      table.push({ [chalk.cyan(key)]: cell(value) });
    }
    process.stdout.write(table.toString() + '\n');
    return;
  }

  if (!Array.isArray(data) || data.length === 0) {
    process.stdout.write(JSON.stringify(response, null, 2) + '\n');
    return;
  }

  const cols = columns ?? Object.keys(data[0] as Record<string, unknown>);
  const table = new Table({
    head: cols.map((c) => chalk.cyan(c)),
  });

  for (const row of data) {
    table.push(cols.map((c) => String((row as Record<string, unknown>)[c] ?? '')));
  }

  process.stdout.write(table.toString() + '\n');
}

/** A value as table text: empty for null, JSON for arrays and objects. */
function cell(value: unknown): string {
  if (value === null || value === undefined) return '';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}
