// `items search --help` says what each filter matches (API 3.17.1: author is part of a name, any
// case or order; q is a word search over title, abstract, venue, authors and keywords).
import { describe, it, expect } from 'vitest';
import { Command } from 'commander';
import { registerItems } from '../src/commands/items.js';

describe('items search --help', () => {
  it('describes every filter', () => {
    const program = new Command();
    registerItems(program);
    const search = program.commands.find((c) => c.name() === 'items')!.commands.find((c) => c.name() === 'search')!;
    const help = Object.fromEntries(search.options.map((o) => [o.long, o.description]));
    expect(help['--author']).toMatch(/part of an author's name/);
    expect(help['--q']).toMatch(/every word/);
    for (const flag of ['--year', '--doi', '--tag', '--page', '--limit']) expect(help[flag], flag).not.toBe('');
  });
});
