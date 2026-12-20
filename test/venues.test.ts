import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as market from '../src/market/index.js';
import * as jobs from '../src/jobs/index.js';
import * as resale from '../src/resale/index.js';
import { VENUE_REGISTER } from '../src/market/venues-data.js';
import type { OnboardTransport } from '../src/onboard/index.js';

const { VENUES, VENUE_IDS, VENUE_STEPS, VENUES_READ_ON, venues, SALE_STOPS, saleStop } = market;
type Seen = { url: string; method: string; headers: Record<string, string>; body: unknown };
const KEY = 'mb_test_key_0123456789abcdef';
function transport(answer: (u: string, method: string, body: unknown) => [number, unknown], apiKey: string | undefined = KEY) {
  const seen: Seen[] = [];
  const t: OnboardTransport = {
    base: 'https://api.example/v1', ...(apiKey ? { apiKey } : {}),
    fetch: async (url, init) => {
      const body = init?.body ? JSON.parse(init.body) : undefined;
      seen.push({ url, method: init?.method ?? 'GET', headers: init?.headers ?? {}, body });
      const [status, b] = answer(url, init?.method ?? 'GET', body);
      return { ok: status >= 200 && status < 300, status, json: async () => b };
    },
  };
  return { t, seen };
}
const MODULES: Record<string, Record<string, unknown>> = { market, jobs, resale };
const exported = (call: string) => { const [m, fn] = call.split('.'); return typeof MODULES[m!]?.[fn!] === 'function'; };
const REF = '8453:1170141';
const lst = (ref: string) => `lst_${createHash('sha256').update(`list:${ref}`).digest('hex').slice(0, 16)}`;
const AL = 'al_0123456789abcdef';

describe('VENUES: every venue, one table', () => {
  it('holds the ten markets of the register, in its order', () => {
    expect(VENUES.map((v) => v.id)).toEqual([...VENUE_IDS]);
    expect(VENUE_IDS).toEqual(['x402-base', 'erc8183-base', 'memoacp-base', 'bitagent-base', 'olas-base', 'near-agent-market', 'a2a', 'mcp', 'erc8004', 'workflow-nodes']);
    expect(VENUE_REGISTER.markets.map((m) => m.id)).toEqual([...VENUE_IDS]);
    expect(VENUES_READ_ON).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it('never sets a state: each comes from the register by one mapping, and n/a only where the market has no such step', () => {
    const WORD: Record<string, string> = { live: 'live', proven: 'live', partial: 'partial', self_test: 'self-test', claimed: 'not yet', contradicted: 'not yet', none: 'n/a' };
    for (const v of VENUES) {
      const r = VENUE_REGISTER.markets.find((m) => m.id === v.id)!;
      for (const k of VENUE_STEPS) {
        const s = v[k];
        expect(['live', 'partial', 'self-test', 'not yet', 'n/a'], `${v.id}.${k}`).toContain(s.state);
        const word = k === 'paid' ? r.paid?.proof : r[k].register;
        const read = word ? WORD[word] ?? 'not yet' : 'not yet';
        // _VENUE_TRUTH_v2_: the evidence cohort's mark may hold the state lower, never higher, and says so in `capped`
        const m0 = market.markOf(r.cohorts?.[market.VENUE_EVIDENCE_OF], k);
        // a mark older than the register's own read of the step is stale: the newer read stands
        const m = m0 && !(m0.read_at && s.read_on && m0.read_at.slice(0, 10) < s.read_on.slice(0, 10)) ? m0 : null;
        if (s.state !== 'n/a') expect(s.state, `${v.id}.${k}`).toBe(m ? market.capState(read as market.VenueState, m.state) : read);
        else { expect(s.call, `${v.id}.${k} n/a has no call`).toBeNull(); expect(s.says, `${v.id}.${k} n/a says why`).toBeTruthy(); }
        if (s.capped) { expect(s.capped.mark, `${v.id}.${k}`).toBe(m!.mark); expect(s.state).not.toBe(read); }
        if (s.state === 'live' || s.state === 'partial' || s.state === 'self-test') expect(s.read_on, `${v.id}.${k}`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      }
    }
  });
  it('the states as read on the register snapshot', () => {
    const at = (id: string) => VENUES.find((v) => v.id === id)!;
    expect(VENUE_STEPS.map((k) => at('x402-base')[k].state)).toEqual(['live', 'live', 'live', 'not yet']);
    // ERC-8183 settle: the register's self-test; the operator's mark reads partial on Virtuals' own read, so it is not capped
    expect(VENUE_STEPS.map((k) => at('erc8183-base')[k].state)).toEqual(['not yet', 'self-test', 'self-test', 'self-test']);
    expect(at('erc8183-base').settle.capped).toBeUndefined();
    // Olas list: proven by the register after the feature matrix's older read of the list, so no mark holds it down
    expect(at('olas-base').list).toMatchObject({ state: 'live', register: 'live' });
    expect(at('olas-base').list.capped).toBeUndefined();
    expect(VENUE_STEPS.map((k) => at('near-agent-market')[k].state)).toEqual(['live', 'not yet', 'not yet', 'not yet']);
    expect(VENUE_STEPS.map((k) => at('erc8004')[k].state)).toEqual(['live', 'n/a', 'n/a', 'n/a']);
  });
  it('every call named is really exported, by its module', () => {
    for (const v of VENUES) for (const k of VENUE_STEPS) { const c = v[k].call; if (c) expect(exported(c), `${v.id}.${k}: ${c}`).toBe(true); }
    expect(VENUES.filter((v) => v.listedBy === 'list-step').map((v) => v.id)).toEqual(['a2a', 'mcp', 'erc8004']);
  });
  it('public text: no internal host, no workflow-tool name, no address, no test-network id', () => {
    expect(JSON.stringify(VENUES)).not.toMatch(/taifoon|\bn8n\b|0x[0-9a-f]{40}|36927/i);
    expect(readFileSync(new URL('../src/market/venues-register.json', import.meta.url), 'utf8')).not.toMatch(/taifoon|\bn8n\b|0x[0-9a-f]{40}/i);
  });
  it('docs/VENUES.md and the README print the same table: Moonbeam\'s public words, a row only for a market proven on mainnet', () => {
    const doc = readFileSync(new URL('../docs/VENUES.md', import.meta.url), 'utf8');
    const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
    const { COHORT_STEPS, provenOnMainnet } = market;
    const open: string[] = [];
    for (const v of VENUES) {
      // _MAINNET_IO_v1_: a cell is the step's public word (live, not yet, n/a), never the finer state
      const m = v.cohorts.moonbeam;
      const row = `| ${v.name} | ${v.does} | ${COHORT_STEPS.map((k) => m[k].publicState).join(' | ')} |`;
      for (const [name, text] of [['README.md', readme], ['docs/VENUES.md', doc]] as const) {
        if (v.moonbeamLists && provenOnMainnet(v)) expect(text, `${name} ${v.id}`).toContain(row);
        else expect(text, `${name} ${v.id}`).not.toContain(`| ${v.name} |`);
        // _README_VENUES_v1_: a cut market is named once, never given a row
        if (!v.moonbeamLists) expect(text.match(/Moonbeam does not list agents on [^\n]+/)?.[0], `${name} ${v.id}`).toContain(v.name);
      }
      if (v.moonbeamLists && !provenOnMainnet(v)) open.push(v.name);
    }
    // a market Moonbeam lists on with no step proven on mainnet is named in the sentence under the table
    for (const text of [readme, doc]) for (const name of open) expect(text.match(/^Not yet: [^\n]+/m)?.[0] ?? '', name).toContain(name);
    for (const s of SALE_STOPS) expect(doc, s.id).toContain(`| ${s.order} | \`${s.id}\` | ${s.label} |`);
    expect(`${doc}\n${readme}`).not.toMatch(/taifoon|\bn8n\b|0x[0-9a-f]{40}|36927/i);
  });
  it('venues() answers the shipped table without a transport', async () => {
    const r = await venues();
    expect(r.venues).toHaveLength(10); expect(r.readOn).toBe(VENUES_READ_ON); expect(r.readAt).toBeNull(); expect(r.unread).toEqual([]);
  });
  it('venues(t, { agent }) folds in the markets\' own reads and the agent\'s list step, never a state', async () => {
    const { t, seen } = transport((u) => u.endsWith('/venues')
      ? [200, { ok: true, read_at: '2026-11-08T10:00:00Z', markets: [{ id: 'x402', name: 'x402 Bazaar', status: 'discover-only', usd_7d: 400544.75 }, { id: 'olas', name: 'Olas Mech marketplace', status: 'live', usd_7d: 74.57 }] }]
      : [200, { list: { id: lst(REF), agent: { ref: REF, name: 'a', class: 'mcp.digest', offer_usdc: null }, markets: { mcp_registry: { state: 'listed', why: null, url: 'https://registry.example/x', tx: null } } } }]);
    const r = await venues(t, { agent: REF });
    expect(seen.map((s) => s.url).sort()).toEqual(['https://api.example/v1/list/' + lst(REF), 'https://api.example/v1/venues']);
    const x = r.venues.find((v) => v.id === 'x402-base')!;
    expect(x.market).toEqual({ name: 'x402 Bazaar', status: 'discover-only', usd_7d: 400544.75 });
    expect(x.list.state).toBe('live');
    const mcp = r.venues.find((v) => v.id === 'mcp')!;
    expect(mcp.agentListing).toMatchObject({ state: 'listed' }); expect(mcp.list.state).toBe(VENUES.find((v) => v.id === 'mcp')!.list.state); // the read never moves the shipped state
    expect(mcp.cohorts).toEqual(VENUES.find((v) => v.id === 'mcp')!.cohorts);
    expect(r.venues.find((v) => v.id === 'a2a')!.agentListing).toBeNull();
    expect(r.readAt).toBe('2026-11-08T10:00:00Z');
  });
  it('a read that fails is named, and the shipped table answers', async () => {
    const { t } = transport(() => [503, { ok: false, error: 'down' }]);
    const r = await venues(t, { agent: REF });
    expect(r.venues.map((v) => v.list.state)).toEqual(VENUES.map((v) => v.list.state));
    expect(r.unread).toHaveLength(2);
  });
});

describe('SALE_STOPS: one sale, stop by stop, paired 1:1 with the Studio', () => {
  const IDS = ['studio', 'offer-in', 'classify', 'listed', 'quote', 'edges', 'hired', 'delivered', 'graded', 'settled', 'legs', 'accrued', 'split', 'vault', 'paid', 'recorded', 'usage'];
  it('17 stops, in order, with stable fields', () => {
    expect(SALE_STOPS.map((s) => s.id)).toEqual(IDS);
    expect(SALE_STOPS.map((s) => s.order)).toEqual(IDS.map((_, i) => i + 1));
    for (const s of SALE_STOPS) expect(Object.keys(s).sort()).toEqual(['call', 'fn', 'hop', 'id', 'label', 'module', 'needs', 'order', 'route', 'studio']);
  });
  it('each stop has exactly one SDK call, and it is really exported', () => {
    const bin = readFileSync(new URL('../bin/moonbeam.mjs', import.meta.url), 'utf8');
    for (const s of SALE_STOPS) {
      expect(typeof s.call, s.id).toBe('string'); expect(s.call.split(/[\s,;|]+/).filter((w) => /^(market|resale)\./.test(w)).length, s.id).toBeLessThanOrEqual(1);
      if (s.module === 'cli') { expect(s.call).toBe(`npx moonbeam ${s.fn}`); expect(bin).toContain(`cmd === '${s.fn}'`); continue; }
      expect(['market', 'resale']).toContain(s.module);
      expect(s.call).toBe(`${s.module}.${s.fn}`);
      expect(exported(s.call), s.call).toBe(true);
      expect(s.needs === 'offline').toBe(s.route === null);
    }
  });
  it('the pairing the Studio shows', () => {
    expect(Object.fromEntries(SALE_STOPS.map((s) => [s.id, s.call]))).toEqual({
      studio: 'npx moonbeam workflows', 'offer-in': 'market.searchSellers', classify: 'market.checkAgent', listed: 'market.publishListing',
      quote: 'resale.quoteSale', edges: 'market.layerListings', hired: 'market.hirePlan', delivered: 'market.handOver', graded: 'market.composeGrade',
      settled: 'market.jobRecord', legs: 'resale.legsByName', accrued: 'market.saleLedger', split: 'market.payoutQueues', vault: 'market.vaultPolicy',
      paid: 'market.salePaid', recorded: 'market.saleRecord', usage: 'market.keyStanding',
    });
    expect(saleStop('tutorial-stop:paid')?.route).toBe('GET /resale/sales/:id');
    expect(saleStop('nope')).toBeNull();
  });
  it('salePaid reads the payout on the sale and leaves out who paid and to which wallet', async () => {
    const SALE = 'rs_mi8x2k1a_0123456789';
    const PAYTO = '0x' + 'ab'.repeat(20);
    const { t, seen } = transport(() => [200, { ok: true, rule: 'RESALE_SALE_READ_v1', sale: { id: SALE, at: '2026-11-21T10:00:00.000Z',
      payment: { tx: '0x' + '11'.repeat(32), pay_to: PAYTO, payer: PAYTO }, payout: { state: 'paid', why: 'released', network: 'eip155:8453' },
      seller_payment: { units: '9000', tx: '0x' + '22'.repeat(32), network: 'eip155:8453' } }, delivery: null, listing: null }]);
    const p = await market.salePaid(t, SALE);
    expect(seen[0]!.url).toBe(`https://api.example/v1/resale/sales/${SALE}`);
    expect(p).toEqual({ id: SALE, at: '2026-11-21T10:00:00.000Z', state: 'paid', why: 'released', network: 'eip155:8453', tx: '0x' + '22'.repeat(32), units: '9000' });
    expect(JSON.stringify(p)).not.toContain(PAYTO.slice(2));
    const owed = transport(() => [200, { ok: true, sale: { id: SALE, payout: { state: 'owed', why: 'waiting for the weekly release' } } }]);
    expect(await market.salePaid(owed.t, SALE)).toMatchObject({ state: 'owed', tx: null, units: null });
    const bad = transport(() => [400, { ok: false, code: 'bad_id' }]);
    await expect(market.salePaid(bad.t, 'x')).rejects.toThrow();
  });
});

describe('the journey as calls', () => {
  it('listIdOf derives the layer\'s id', async () => {
    expect(await market.listIdOf(REF)).toBe(lst(REF));
    await expect(market.listIdOf('1:2')).rejects.toThrow(RangeError);
  });
  it('listOn asks on your key; listStatus reads, null when never listed', async () => {
    const view = { id: lst(REF), agent: { ref: REF, name: 'a', class: 'mcp.digest', offer_usdc: null }, markets: { erc8004: { state: 'queued', why: null, url: null, tx: null } }, fee: { usdc: '0' } };
    const { t, seen } = transport((u, m) => (m === 'POST' ? [202, { list: view }] : u.endsWith(lst('8453:2')) ? [404, { ok: false, code: 'not_found' }] : [200, { list: view }]));
    expect((await market.listOn(t, REF, ['erc8004'])).fee).toEqual({ usdc: '0' });
    expect(seen[0]).toMatchObject({ method: 'POST', url: 'https://api.example/v1/list', body: { agent: REF, markets: ['erc8004'] } });
    expect(seen[0]!.headers['x-api-key']).toBe(KEY);
    expect((await market.listStatus(t, REF))?.id).toBe(lst(REF));
    expect(await market.listStatus(t, '8453:2')).toBeNull();
    await expect(market.listOn(t, REF, ['virtuals' as never])).rejects.toThrow(RangeError);
    const none = transport(() => [200, {}], '');
    await expect(market.listOn(none.t, REF)).rejects.toMatchObject({ status: 401, code: 'key_required' });
    expect(none.seen).toHaveLength(0);
  });
  it('_LIST_MARKET_v1_: the list markets are coord\'s venue rows; Virtuals ACP lists an outside seller by its board row, its approval read back', async () => {
    // derived from the snapshot (venues-register.json list_markets), never typed: the directories by default, the market venue when named
    expect(market.LIST_MARKETS).toEqual(['a2a_registry', 'erc8004', 'mcp_registry']);
    const virtuals = market.LIST_MARKET_OF['erc8183-base']!;
    expect(market.LIST_ALL_MARKETS).toContain(virtuals);
    expect(market.LIST_MARKETS).not.toContain(virtuals);
    const BOARD = 'x402:6571678d37f0';
    const link = 'https://app.virtuals.io/acp/agents/00000000-0000-4000-8000-000000000001/signer?requestId=r1';
    const row: market.ListRow = { state: 'held', why: 'the signer waits on its approval', url: 'https://app.virtuals.io/acp/agents/00000000-0000-4000-8000-000000000001', tx: null,
      owner_step: '1. Approve Moonbeam\'s signer for this agent on Virtuals (the link lasts five minutes)', approval: { url: link, expires_at: '2026-11-22T11:00:00.000Z', kind: 'add-signer' } };
    const held: market.ListView = { id: lst(BOARD), agent: { ref: BOARD, name: 'ax1.vc', class: null, offer_usdc: '0.012' }, markets: { [virtuals]: row } };
    const { t, seen } = transport((_u, m) => (m === 'POST' ? [202, { list: { ...held, markets: { [virtuals]: { state: 'queued', why: null, url: null, tx: null } } } }] : [200, { list: held }]));
    const custom = { name: 'ax1.vc', offerings: [{ name: 'Market verdict', priceUsdc: 0.012 }] };
    expect((await market.listOn(t, BOARD, [virtuals], { custom })).markets[virtuals]?.state).toBe('queued');
    expect(seen[0]).toMatchObject({ method: 'POST', url: 'https://api.example/v1/list', body: { agent: BOARD, markets: [virtuals], custom } });
    expect(await market.listIdOf(BOARD)).toBe(lst(BOARD));
    const v = await market.listStatus(t, BOARD);
    expect(seen[1]!.url).toBe(`https://api.example/v1/list/${lst(BOARD)}`);
    expect(market.listApproval(v, 'erc8183-base')).toEqual({ step: row.owner_step, url: link, expires_at: '2026-11-22T11:00:00.000Z' });
    expect(market.listApproval({ ...v!, markets: { [virtuals]: { ...row, state: 'listed' } } }, 'erc8183-base')).toBeNull();
    expect(market.listApproval(v, 'mcp')).toBeNull();
    // a board row lists on a market venue alone; a directory lists an agent by its ERC-8004 id
    await expect(market.listOn(t, BOARD)).rejects.toThrow(/board row/);
    await expect(market.listOn(t, BOARD, ['erc8004', virtuals])).rejects.toThrow(RangeError);
    await expect(market.listOn(t, BOARD, [virtuals], { custom: { offerings: [{ name: 'x', priceUsdc: -1 }] } })).rejects.toThrow(/positive/);
    expect(seen).toHaveLength(2);
  });
  it('_LIST_VENUES_v1_: a listing reaches every agent venue whose list step coord reads live, counted from the register', async () => {
    const lv = VENUE_REGISTER.list_venues!;
    // the snapshot's counts are coord's: its venue rows, those with a live list step, and the venues kept
    expect(lv.registry).toBeGreaterThan(lv.list_live);
    expect(market.LIST_STEP_VENUES).toEqual(Object.keys(lv.rows));
    expect(market.LIST_STEP_VENUES.length).toBeGreaterThan(Object.keys(market.LIST_MARKET_OF).length);
    for (const v of Object.keys(market.LIST_MARKET_OF)) expect(market.LIST_STEP_VENUES).toContain(v);
    // the plan names every venue: planned on the list step's market, refused with its reason where the step has none
    const plan = market.listReachOf(null);
    expect(plan.map((p) => p.venue)).toEqual(market.LIST_STEP_VENUES);
    for (const p of plan) expect(p).toEqual(lv.rows[p.venue]!.market
      ? { venue: p.venue, market: lv.rows[p.venue]!.market, plan: 'planned', reason: null, row: null }
      : { venue: p.venue, market: null, plan: 'refused', reason: 'no_list_market', row: null });
    // read from the list step's record (public, nothing sent): a planned market carries its row
    const mcp = market.LIST_MARKET_OF['mcp']!;
    const row: market.ListRow = { state: 'listed', why: null, url: 'https://registry.example/x', tx: null };
    const { t, seen } = transport(() => [200, { list: { id: lst(REF), agent: { ref: REF, name: 'x', class: null, offer_usdc: null }, markets: { [mcp]: row } } }], undefined);
    const read = await market.listReach(t, REF);
    expect(read.find((p) => p.venue === 'mcp')?.row).toEqual(row);
    expect(seen).toEqual([expect.objectContaining({ method: 'GET', url: `https://api.example/v1/list/${lst(REF)}` })]);
  });
  it('_LIST_VENUES_v1_: the venues are chosen by register fields, never by name', async () => {
    // @ts-expect-error a script module without types
    const { listVenuesOf } = await import('../scripts/list-venues-lib.mjs');
    const out = (list: string, standing = 'open') => ({ outbound: { steps: { list }, standing } });
    const reg = { schema: 'taifoon.venues.registry.v1', venues: {
      agents: { kind: 'onchain_market', pipeline: { id: 'agents' } }, dir: { kind: 'protocol', pipeline: { id: 'dir' }, list_market: 'm_dir' },
      named: { kind: 'onchain_market', pipeline: { id: 'named' }, list_market: 'm_named' }, gpu: { kind: 'own' }, api: { kind: 'inference_api' },
      bought: { kind: 'onchain_market', pipeline: { id: 'bought' } }, later: { kind: 'onchain_market', pipeline: { id: 'later' } }, n8n: { kind: 'workflow', pipeline: { id: 'n8n' } } } };
    const onboard = { schema: 'taifoon.venue-onboard.v1', venues: {
      agents: out('live'), dir: out('live'), named: out('partial'), gpu: out('live', 'ours'), api: out('live'), bought: out('live', 'buy_only'), later: out('partial'), n8n: out('live') } };
    // live and an agent venue; or a market of the list step, its step live or not; the workflow venue under its public id
    expect(listVenuesOf(reg, onboard)).toEqual({ rule: '_LIST_VENUES_v1_', registry: 8, list_live: 6, rows: {
      agents: { market: null, directory: false }, dir: { market: 'm_dir', directory: true }, named: { market: 'm_named', directory: false }, 'workflow-nodes': { market: null, directory: false } } });
    expect(() => listVenuesOf(reg, { ...onboard, venues: { ...onboard.venues, ghost: out('live') } })).toThrow(/ghost/);
  });
  it('pause, go live again, delist (for good, confirmed)', async () => {
    const { t, seen } = transport((u, _m, b) => [200, { ok: true, listing: { id: AL, status: u.endsWith('/publish') ? 'live' : (b as { status: string }).status }, ...(u.endsWith('/publish') ? { probe: [] } : {}) }]);
    expect((await market.pauseListing(t, AL)).listing.status).toBe('paused');
    expect((await market.resumeListing(t, AL)).listing.status).toBe('live');
    await expect(market.delistListing(t, AL, { confirm: 'al_ffffffffffffffff' })).rejects.toThrow(/for good/);
    expect((await market.delistListing(t, AL, { confirm: AL })).listing.status).toBe('archived');
    expect(seen.map((s) => `${s.method} ${s.url.replace('https://api.example/v1', '')} ${JSON.stringify(s.body)}`)).toEqual([
      `POST /agent-listings/${AL} {"status":"paused"}`, `POST /agent-listings/${AL}/publish {}`, `POST /agent-listings/${AL} {"status":"archived"}`]);
  });
  it('register8004Calls: the listing\'s own file inline, the call unsigned, the signer named', async () => {
    const reg = { type: 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1', name: 'Summary bot' };
    const { t, seen } = transport((u) => u.endsWith('/assurance/call')
      ? [200, { ok: true, calls: [{ action: 'register-8004', chainId: 8453, to: '0x8004a169fb4a3325136eb29fa0ceb6d2e539a432', data: '0xf2c298be', value: '0' }] }]
      : [200, { ok: true, listing: { id: AL }, export: { erc8004: { exportable: true, registration: reg } } }]);
    const r = await market.register8004Calls(t, AL);
    expect(r.sent).toBe(false); expect(r.signer).toMatch(/your wallet/);
    expect(r.uri).toBe(`data:application/json;base64,${Buffer.from(JSON.stringify(reg)).toString('base64')}`);
    expect(seen[1]!.body).toEqual({ chainId: 8453, action: { kind: 'register-8004', agentURI: r.uri } });
    expect(r.calls).toHaveLength(1);
    expect(market.inlineRegistration({ exportable: true, registration: { d: 'x'.repeat(3000) } })).toMatchObject({ ok: false });
    expect(market.inlineRegistration({ exportable: false, why: ['no door'], registration: reg })).toEqual({ ok: false, why: 'no door' });
  });
  it('usage and keys read on your key', async () => {
    const { t, seen } = transport((u) => [200, u.includes('/access/usage') ? { families: { rpc: { calls: 3 } }, total: { calls: 3 }, by_day: [], keys: [] } : { keys: [{ prefix: 'mb_' }], recent_changes: [] }]);
    expect((await market.usage(t)).families).toEqual({ rpc: { calls: 3 } });
    expect((await market.tenantKeys(t)).keys).toEqual([{ prefix: 'mb_' }]);
    expect(seen.map((s) => s.url)).toEqual(['https://api.example/v1/access/usage?window=month&scope=tenant', 'https://api.example/v1/tenant/keys']);
  });
  it('planOffers reads the 402 answer, sends no key and asks for no key', async () => {
    const { t, seen } = transport(() => [402, { ok: false, code: 'payment_required', offer: { usdc: 1, units: '1000000', what: '1 USDC on the key\'s balance' },
      monthly: { plans: [{ plan: 'builder', usdc: 99, includes_usdc: 110, per_minute: 1000, days: 30 }, { plan: 'team', usdc: 199, days: 30 }, { plan: 'protocol', usdc: 299, days: 30 }] },
      accepts: [{ network: 'eip155:8453' }, { network: 'eip155:8453' }] }]);
    const r = await market.planOffers(t);
    expect(r.topup).toEqual({ usdc: 1, units: '1000000', what: '1 USDC on the key\'s balance' });
    expect(r.plans.map((p) => [p.plan, p.usdc, p.days])).toEqual([['builder', 99, 30], ['team', 199, 30], ['protocol', 299, 30]]);
    expect(r.networks).toEqual(['eip155:8453']);
    expect(seen[0]!.body).toEqual({}); expect(seen[0]!.headers['x-api-key']).toBeUndefined();
    const minted = transport(() => [201, { api_key: 'x' }]);
    await expect(market.planOffers(minted.t)).rejects.toBeInstanceOf(market.MarketError);
  });
  it('agentSales reads the sale run\'s slice, the layer\'s own hosts said as ours', async () => {
    const slice = (key: string, kind: string, sales: number) => ({ key, kind, sales, buyer_paid_units: '100849', seller_share_units: '1', first_at: null, last_at: null, split: {}, held_by: {}, venues: { 'x402-base': sales }, days: [],
      recent: [{ at: null, class: 'mcp.digest', seller: 'gpu.taifoon.example', venue_in: 'x402-base', venue_out: 'mcp', network: '8453', buyer_paid_units: '1200', seller_share_units: '1000', share: 'kept', held_by: null, tx: '0x01' }] });
    const { t, seen } = transport(() => [200, { generated_at: '2026-11-08T15:58:00Z', by_agent: { rule: 'SALE_SLICES_v1', days: ['2026-11-08'], slices: [slice('class:mcp.digest', 'class', 14)] } }]);
    const r = await market.agentSales(t, 'mcp.digest', { salesUrl: 'https://sales.example/run.json' });
    expect(seen[0]!.url).toBe('https://sales.example/run.json'); expect(seen[0]!.headers['x-api-key']).toBeUndefined();
    expect(r?.slice.sales).toBe(14); expect(r?.slice.recent[0]!.seller).toBe('ours'); expect(r?.readAt).toBe('2026-11-08T15:58:00Z');
    expect(await market.agentSales(t, 'class:risk.address', { salesUrl: 'https://sales.example/run.json' })).toBeNull();
    await expect(market.agentSales(t, 'mcp.digest', { salesUrl: 'http://x' })).rejects.toThrow(RangeError);
  });
  it('olasRequest takes the marketplace\'s 32-byte id', async () => {
    const { t, seen } = transport(() => [200, { ok: true, facts: [] }]);
    await market.olasRequest(t, `0x${'ab'.repeat(32)}`);
    expect(seen[0]!.url).toBe(`https://api.example/v1/judge/evidence/olas/0x${'ab'.repeat(32)}`);
    await expect(market.olasRequest(t, '1')).rejects.toThrow(RangeError);
  });
});

describe('the sale\'s reads', () => {
  it('saleLedger, payoutQueues, claimablePayouts, saleRecord: one GET each', async () => {
    const { t, seen } = transport((u) => {
      if (u.endsWith('/resale')) return [200, { rule: 'a buyer pays once', counts: { routes: 776 }, routes: [{ id: 'r1' }], next: [] }];
      if (u.endsWith('/pipe/queues')) return [200, { at: 1, queues: [{ name: 'settle', why: 'claimable' }], chains: { 'eip155:8453': { settle: { depth: 9, oldest_s: 5 } } } }];
      if (u.includes('/pipe/claimable')) return [200, { at: 1, count: 1, envelopes: [{ id: '0x01', chain: 'eip155:8453', kind: 'settle', venue: 'coord', due: 2, needs_signature: false, open_steps: [] }], how: 'take an open step' }];
      return [200, { root: 'ab', timestamp: 3, leaf_count: 10, peak_count: 2, chains_included: [8453, 1284] }];
    }, '');
    expect((await market.saleLedger(t)).counts).toEqual({ routes: 776 });
    expect((await market.payoutQueues(t)).chains['eip155:8453']?.settle?.depth).toBe(9);
    expect((await market.claimablePayouts(t)).payouts[0]).toMatchObject({ id: '0x01', chain: 'eip155:8453', needs_signature: false });
    expect(await market.saleRecord(t)).toEqual({ root: 'ab', timestamp: 3, leafCount: 10, peakCount: 2, chains: [8453, 1284] });
    expect(seen.map((s) => s.url.replace('https://api.example/v1', ''))).toEqual(['/resale', '/pipe/queues', '/pipe/claimable', '/root']);
  });
  it('vaultPolicy carries the rule and the vaults by id, never their addresses', async () => {
    const { t } = transport(() => [200, { ok: true, policy: { allow: ['register-agent'], chains: [8453], maxValueWei: '0', perHour: 20, requiresHuman: ['give-feedback'] },
      registry: [{ id: 'vault:a', kind: 'signer', address: `0x${'1'.repeat(40)}`, chains: ['eip155:8453'], assets: ['USDC'] }], note: 'moves no funds' }]);
    const r = await market.vaultPolicy(t);
    expect(r.rule).toEqual({ allow: ['register-agent'], chains: [8453], maxValueWei: '0', perHour: 20, requiresHuman: ['give-feedback'] });
    expect(r.vaults).toEqual([{ id: 'vault:a', kind: 'signer', chains: ['eip155:8453'], assets: ['USDC'] }]);
    expect(JSON.stringify(r)).not.toMatch(/0x[0-9a-f]{40}/i);
  });
});

describe('_MARKETS_CUT_v2_: Moonbeam lists wherever the listed register holds no cut row', () => {
  it('MOONBEAM_LISTS_ON is every market less the cut rows, and each row says so', () => {
    const cut = market.VENUES.filter((v) => VENUE_REGISTER.markets.find((m) => m.id === v.id)?.cohorts?.moonbeam?.cut).map((v) => v.id);
    expect([...market.MOONBEAM_LISTS_ON].sort()).toEqual(market.VENUES.map((v) => v.id).filter((id) => !cut.includes(id)).sort());
    for (const id of cut) expect(market.listsOn(id), id).toBe(false);
    for (const v of market.VENUES) expect(v.moonbeamLists, v.id).toBe(market.listsOn(v.id));
  });
});

describe('_VENUE_TESTED_v1_: a tested mark needs an I/O fixture of this SDK', () => {
  it('names a test/io JSON file that exists, never a path outside it', async () => {
    // @ts-expect-error a plain .mjs script with no types
    const { isIoFixture } = await import('../scripts/tested-fixture.mjs');
    const f = readdirSync(new URL('./io/fixtures', import.meta.url), { recursive: true }).map(String).find((p) => p.endsWith('.json'))!;
    expect(isIoFixture(`test/io/fixtures/${f}`)).toBe(true);
    expect(isIoFixture(undefined)).toBe(false);
    expect(isIoFixture('test/io/fixtures/none/missing.json')).toBe(false);
    expect(isIoFixture('test/io/../../package.json')).toBe(false);
    expect(isIoFixture('src/market/venues-register.json')).toBe(false);
  });
});
