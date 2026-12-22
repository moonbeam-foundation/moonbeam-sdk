// The public copy of the payment scheme, made from the source by rule: the functions the SDK declares (payment-scheme.d.mts) and what
// they use, without comments, with the arithmetic they import inlined, and with no pointer into internal code. The same source always
// gives the same copy, so the pin (the sha256 of every input and of the copy) proves where each number comes from.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parse } from '@babel/parser';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const FILES = Object.freeze({
  copy: join(root, 'src/resale/payment-scheme.mjs'), types: join(root, 'src/resale/payment-scheme.d.mts'), profile: join(root, 'src/resale/index.ts'),
  pin: join(root, 'src/resale/payment-scheme.pin.json'), quotes: join(root, 'test/fixtures/resale/quotes.json'),
});
const SOURCE = 'packages/resale/core/payment-scheme.mjs';
export const sha = (b) => createHash('sha256').update(b).digest('hex');

/** A venue outside the SDK's own fee table stays refused: the source's second list of venues is empty here. */
const EMPTIED = { POSTED_FEES: 'Object.freeze({})' };
/** Record fields that only point at internal code or decisions. */
const POINTERS = new Set(['code', 'standard', 'decisions', 'not_priced', 'tests']);
const RENAMED = { GenieRefusal: 'AmountRefusal' };
/** What no string of the copy may name: internal code, a decision, a host of the operator, an account by its shortened address. */
const INTERNAL = /automatch|harvesters\/|pipeline\/|judge\/|\bsite (?:src|lib)|\b[\w-]+\.cue\b|coord-lang|lang\/|owner step|\bD\d{2}\b|taifoon(?!\.payment\.)|[0-9a-f]{6,}…|(?:issue|PR) ?#?\d/i;
/** An account in the 64-hex form of a chain whose accounts are not contracts. */
const ACCOUNT = /^[0-9a-f]{64}$/;

const parsed = (code, ts = false) => parse(code, { sourceType: 'module', plugins: ts ? [['typescript', { dts: true }]] : [] });
const isNode = (v) => v && typeof v === 'object' && typeof v.type === 'string';
function walk(node, see, parent = null, key = null) {
  if (see(node, parent, key) === false) return;
  for (const [k, v] of Object.entries(node)) {
    if (k === 'loc' || /comments$/i.test(k)) continue;
    for (const c of Array.isArray(v) ? v : [v]) if (isNode(c)) walk(c, see, node, k);
  }
}
const isName = (n, parent, key) => n.type === 'Identifier' && !(key === 'property' && !parent.computed) && !(key === 'key' && !parent.computed && !parent.shorthand);
const declared = (s) => { const d = s.type === 'ExportNamedDeclaration' ? s.declaration : s; return d ? (d.declarations ?? [d]).map((x) => x.id?.name).filter(Boolean) : []; };

/** A text without its internal pointers: a bracket that holds one goes, then a clause that holds one. */
function publicText(t) {
  if (!INTERNAL.test(t)) return t;
  const cut = t.replace(/\s*\([^()]*\)/g, (b) => (INTERNAL.test(b) ? '' : b));
  return cut.split(/(?<=[;.]) /).filter((c) => !INTERNAL.test(c)).join(' ').replace(/[;\s]+$/, (e) => (INTERNAL.test(cut) ? '' : e));
}

/** The kept statements of one module as text, for the names asked of it. `members` = names of an exported record's functions. */
function keep(code, names, { imports = () => { throw new Error('a nested import'); }, exported = new Set() } = {}) {
  const ast = parsed(code); const body = ast.program.body;
  const owner = new Map(body.flatMap((s) => declared(s).map((n) => [n, s])));
  const from = new Map(body.filter((s) => s.type === 'ImportDeclaration').flatMap((s) => s.specifiers.map((x) => [x.local.name, { module: s.source.value, name: x.imported.name }])));
  const kept = new Map(); const queue = [...names];
  while (queue.length) {
    const n = queue.pop(); const s = owner.get(n); if (!s || kept.has(s)) continue;
    const edits = []; kept.set(s, edits);
    const cut = (a, b, text = '') => edits.push([a, b, text]);
    if (s.type === 'ExportNamedDeclaration' && !declared(s).some((d) => exported.has(d))) cut(s.start, s.declaration.start);
    // an entry of a record or a list goes with the comma after it
    const listed = (list, i) => cut(list[i].start, list[i + 1]?.start ?? list[i].end + /^\s*,?/.exec(code.slice(list[i].end))[0].length);
    walk(s, (node, parent, key) => {
      if (node.type === 'VariableDeclarator' && EMPTIED[node.id.name]) { cut(node.init.start, node.init.end, EMPTIED[node.id.name]); return false; }
      if (node.type === 'ObjectProperty' && parent.type === 'ObjectExpression' && POINTERS.has(node.key.name)) { listed(parent.properties, parent.properties.indexOf(node)); return false; }
      if (node.type === 'StringLiteral') {
        if (ACCOUNT.test(node.value)) cut(node.start, node.end, 'null');
        else if (INTERNAL.test(node.value)) {
          const t = publicText(node.value);
          if (!t && parent.type === 'ArrayExpression') listed(parent.elements, parent.elements.indexOf(node)); else cut(node.start, node.end, `'${t.replace(/[\\']/g, '\\$&')}'`);
        }
        return false;
      }
      if (node.type === 'TemplateElement') { if (INTERNAL.test(node.value.raw)) cut(node.start, node.end, publicText(node.value.raw)); return false; }
      if (node.type === 'MemberExpression' && !node.computed && node.object.type === 'Identifier' && from.has(node.object.name)) {
        imports(from.get(node.object.name), node.property.name); cut(node.start, node.end, node.property.name); return false;
      }
      if (!isName(node, parent, key)) return undefined;
      if (from.has(node.name)) throw new Error(`the source uses ${node.name} of ${from.get(node.name).module} in a way the copy has no rule for`);
      if (RENAMED[node.name]) cut(node.start, node.end, RENAMED[node.name]);
      if (owner.has(node.name)) queue.push(node.name);
      return undefined;
    });
    for (const c of ast.comments) if (c.start >= s.start && c.end <= s.end) cut(c.start, c.end);
  }
  return body.filter((s) => kept.has(s)).map((s) => {
    let out = ''; let i = s.start;
    for (const [a, b, text] of kept.get(s).sort((x, y) => x[0] - y[0] || y[1] - x[1])) { if (a < i) { if (b > i) { if (text) throw new Error('two rules cut the same text'); i = b; } continue; } out += code.slice(i, a) + text; i = b; }
    return (out + code.slice(i, s.end)).split('\n').map((l) => l.trimEnd()).filter(Boolean).join('\n');
  });
}

/** The value names the SDK's types declare: the copy's exports. */
const declaredExports = () => new Set(parsed(readFileSync(FILES.types, 'utf8'), true).program.body.filter((s) => s.type === 'ExportNamedDeclaration' && /^(?:Variable|TSDeclareF|F)/.test(s.declaration?.type ?? '')).flatMap(declared));

/** The public copy of a source. `moduleOf(specifier)` gives the text of a module it imports. */
export function publicCopy(source, moduleOf) {
  const exported = declaredExports(); const asked = new Map();
  const own = keep(source, exported, { exported, imports: (from, member) => { const k = `${from.module} ${from.name}`; asked.set(k, { ...from, members: (asked.get(k)?.members ?? new Set()).add(member) }); } });
  const inlined = [...asked.values()].flatMap(({ module, name, members }) => {
    const code = moduleOf(module); const record = parsed(code).program.body.find((s) => declared(s).includes(name));
    const init = record?.declaration?.declarations?.[0]?.init; const object = init?.type === 'CallExpression' ? init.arguments[0] : init;
    const picked = [...members].map((m) => { const p = object?.properties?.find((x) => x.key?.name === m); if (!p) throw new Error(`${module} ${name}.${m} is not there`); return `const ${m} = ${code.slice(p.value.start, p.value.end)};`; });
    const uses = new Set(); for (const p of picked) walk(parsed(p).program, (n, parent, key) => { if (n !== null && parent && isName(n, parent, key)) uses.add(n.name); });
    return [...keep(code, uses), ...picked];
  });
  const copy = `// Generated by scripts/sync.mjs from the source its pin names: do not edit.\n${[...inlined, ...own].join('\n\n')}\n`;
  const names = parsed(copy).program.body.flatMap(declared);
  const lost = [...exported].filter((n) => !names.includes(n));
  if (lost.length) throw new Error(`the source no longer has ${lost.join(', ')}: payment-scheme.d.mts declares them`);
  if (new Set(names).size !== names.length) throw new Error('two modules declare one name');
  if (INTERNAL.test(copy)) throw new Error(`the copy still names something internal: ${INTERNAL.exec(copy)[0]}`);
  return copy;
}

/** The source and the modules it imports, read from git at `ref` (never from a working folder). */
export function readSource(repo, ref = 'origin/HEAD') {
  const git = (...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', maxBuffer: 1 << 26 });
  const source = git('show', `${ref}:${SOURCE}`);
  const modules = Object.fromEntries(parsed(source).program.body.filter((s) => s.type === 'ImportDeclaration').map((s) => [s.source.value, git('show', `${ref}:${posix.join(posix.dirname(SOURCE), s.source.value)}`)]));
  return { source, modules, commit: git('log', '-1', '--format=%h', '--abbrev=8', ref, '--', SOURCE).trim() };
}

const CASES = Object.freeze([[0, 0], [1, 0], [8000, 1000], [9207, 0], [1_000_001, 250]]);
const profileList = (name) => {
  for (const s of parse(readFileSync(FILES.profile, 'utf8'), { sourceType: 'module', plugins: ['typescript'] }).program.body) {
    if (!declared(s).includes(name)) continue;
    let list = null; walk(s, (n) => { if (n.type === 'ArrayExpression') list ??= n.elements.map((e) => e.value); });
    return list;
  }
  throw new Error(`src/resale/index.ts has no ${name}`);
};
/** The source's own quotes for every venue pair the SDK sells: the source runs as it is, from a folder of its own. */
export async function recordQuotes({ source, modules }) {
  const dir = mkdtempSync(join(tmpdir(), 'scheme-'));
  try {
    for (const [f, text] of [['scheme.mjs', source], ...Object.entries(modules)]) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), text); }
    const m = await import(pathToFileURL(join(dir, 'scheme.mjs')).href);
    const own = profileList('OWN_LABELS'); const ins = [...profileList('BASE_VENUES'), ...own]; const outs = [...new Set([...Object.keys(m.VENUE_FEES), ...own])];
    const rows = ins.flatMap((venue_in) => outs.flatMap((venue_out) => CASES.map(([price, markup_bps]) => {
      const q = m.quoteSale({ venue_in, venue_out, seller_price: String(price), our_fee: { rule: 'wall' }, reseller: markup_bps ? { tenant: 'tenant', markup_bps } : null });
      if (!q.ok) throw new Error(`${venue_in} → ${venue_out}: ${q.why}`);
      const leg = (id) => q.legs.find((l) => l.leg === id).units;
      return [venue_in, venue_out, price, markup_bps, leg('our_fee'), q.venue_fee.in.units, q.venue_fee.out.units, leg('seller_share'), leg('reseller_markup'), q.list_units, q.price_to_buyer].join(' ');
    })));
    return { columns: 'venue_in venue_out seller_price markup_bps our_fee venue_fee_in venue_fee_out seller_share reseller_markup list_units price_to_buyer', rows };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** Everything the sync writes, as text: { path: text }, with the pin that ties the copy to its source. */
export async function generated(repo, ref) {
  const read = readSource(repo, ref); const copy = publicCopy(read.source, (s) => read.modules[s]);
  const source_sha256 = sha([read.source, ...Object.values(read.modules)].map(sha).join('\n'));
  const pin = {
    about: 'Moonbeam’s one payment scheme (ONE_PAYMENT_SCHEME_v1): a public copy made from its source by scripts/sync.mjs, without comments and internal pointers; do not edit it',
    source: `the coordination layer: ${SOURCE}`, commit: read.commit, source_sha256, sha256: sha(copy),
  };
  const quotes = { about: 'quotes of the source itself, recorded by scripts/sync.mjs', source_sha256, ...(await recordQuotes(read)) };
  return { commit: read.commit, files: { [FILES.copy]: copy, [FILES.pin]: `${JSON.stringify(pin, null, 2)}\n`, [FILES.quotes]: `${JSON.stringify(quotes, null, 1)}\n` } };
}
