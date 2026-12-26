// Number options are checked before anything is sent: a value that isn't a whole number used to
// reach the API as NaN or null (parseInt), which then refused it or, before 3.15.0, ignored it.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { Command } from 'commander';
import { parsePositiveInt, parseWholeNumber } from '../src/options.js';
import { registerAudit } from '../src/commands/audit.js';
import { registerSections } from '../src/commands/sections.js';
import { registerInbox } from '../src/commands/inbox.js';
import { registerDiscover } from '../src/commands/discover.js';
import { registerItems } from '../src/commands/items.js';
import { registerRelations } from '../src/commands/relations.js';

describe('number option parsers', () => {
  it('parsePositiveInt takes 1, 2, 50 and refuses the rest', () => {
    expect(parsePositiveInt('1')).toBe(1);
    expect(parsePositiveInt(' 50 ')).toBe(50);
    for (const bad of ['abc', '0', '-3', '2.5', '', '10abc']) expect(() => parsePositiveInt(bad), bad).toThrow(/positive whole number/);
  });
  it('parseWholeNumber takes any whole number, 0 and negatives included', () => {
    expect(parseWholeNumber('0')).toBe(0);
    expect(parseWholeNumber('-2')).toBe(-2);
    expect(parseWholeNumber('7')).toBe(7);
    for (const bad of ['abc', '1.5', '', '3x']) expect(() => parseWholeNumber(bad), bad).toThrow(/whole number/);
  });
});

describe('commands refuse a bad number before sending anything', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  async function run(register: (p: Command) => void, args: string[]) {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: [] }), text: async () => '{"data":[]}', headers: new Headers() }));
    process.env['REFHUB_API_KEY'] = 'rhk_test';
    let err = '';
    const quiet = (c: Command) => { c.exitOverride(); c.configureOutput({ writeErr: (s) => { err += s; }, writeOut: () => {} }); c.commands.forEach(quiet); };
    const program = new Command();
    program.option('--api-key <key>').option('--table');
    register(program);
    quiet(program);
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    await program.parseAsync(['node', 'refhub', ...args]).catch(() => {});
    return { err, fetched: vi.mocked(fetch).mock.calls.length };
  }

  const cases: [string, (p: Command) => void, string[]][] = [
    ['audit --limit abc', registerAudit, ['audit', '--vault', 'v', '--limit', 'abc']],
    ['audit --page 0', registerAudit, ['audit', '--vault', 'v', '--page', '0']],
    ['sections create --position abc', registerSections, ['sections', 'create', '--vault', 'v', '--name', 'n', '--position', 'abc']],
    ['sections update --position 1.5', registerSections, ['sections', 'update', 's', '--vault', 'v', '--position', '1.5']],
    ['inbox list --limit x', registerInbox, ['inbox', 'list', '--limit', 'x']],
    ['items list --page abc', registerItems, ['items', 'list', '--vault', 'v', '--page', 'abc']],
    ['items search --year twenty', registerItems, ['items', 'search', '--vault', 'v', '--q', 'x', '--year', 'twenty']],
    ['discover search --limit -1', registerDiscover, ['discover', 'search', '--q', 'x', '--limit', '-1']],
    ['relations scan --limit abc', registerRelations, ['relations', 'scan', '--vault', 'v', '--limit', 'abc']],
  ];
  for (const [label, register, args] of cases) {
    it(label, async () => {
      const { err, fetched } = await run(register, args);
      expect(err).toMatch(/whole (number|year)/);
      expect(fetched).toBe(0);
    });
  }

  it('still sends a good value', async () => {
    const { fetched } = await run(registerAudit, ['audit', '--vault', 'v', '--limit', '5']);
    expect(fetched).toBe(1);
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toContain('per_page=5');
  });
});

describe('items search --year ""', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
  it('searches without a year, rather than sending an empty one', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: [] }), text: async () => '{"data":[]}', headers: new Headers() }));
    process.env['REFHUB_API_KEY'] = 'rhk_test';
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const program = new Command().option('--api-key <key>').option('--table');
    registerItems(program);
    await program.parseAsync(['node', 'refhub', 'items', 'search', '--vault', 'v', '--q', 'x', '--year', '']);
    expect(String(vi.mocked(fetch).mock.calls[0][0])).not.toContain('year=');
  });
});
