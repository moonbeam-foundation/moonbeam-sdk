// _SALE_WALK_IO_v1_: the sale walk listed -> hired -> delivered -> graded -> settled of every kept market that has a buy or a sell row
// (src/market/venue-paths.json), through coord's machine (canMove; a move it does not have throws MoveRefused). Each step is served
// from the recorded coord read that proves it, so nothing here asks the network:
//   listed, hired, delivered, settled  the market's read fixtures at that light (test/io/coverage.json, test/io/fixtures);
//   graded                             coord's devnet rehearsal of the grade-gated walk (GET /v1/settle/rehearse/:id), for a market
//                                      whose settlement-core row moves money on a grade;
//   settled                            also names the market's rows of coord's settlement table (GET /v1/settle/core).
// The reads of test/io/sale-walk/ are recorded unkeyed through io-live: node scripts/record-api-rung.mjs --sale-walk.
// A step with no proving read is not walked. test/io/sale-walk/walked.json pins the steps walked today: losing one fails.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { MoveRefused, canMove, enterState, nextStates } from '../../src/market/states.js';
import { VENUES } from '../../src/market/venues.js';

const root = join(__dirname, '..', '..');
const json = <T>(p: string): T => JSON.parse(readFileSync(join(root, p), 'utf8')) as T;

type Fixture = { op: string; request: { method: string; path: string }; response: { status: number; body: unknown }; wall?: boolean; coord_sha?: string };
type CoreRow = { id: string; venue: string; side: string; money_moves_on: string; gate: string; live?: string };
type Rehearsal = { id: string; state: string; network: number; devnet: boolean; grade_gate: { core: string }; steps: { step: string; ok: boolean }[]; receipt: { conserved: boolean } };
type Cell = { market: string; stage: string; dir: string; op: string | null; fixture?: string | null };

const WALK = 'test/io/sale-walk';
const paths = json<{ rows: { market: string; op: string }[] }>('src/market/venue-paths.json');
const cells = json<{ cells: Cell[] }>('test/io/coverage.json').cells;
const walked = json<Record<string, string[]>>(`${WALK}/walked.json`);

/** a recorded coord read, as served: a GET of coord's /v1 that answered (a priced door's 402 with its terms is that door's answer) */
function serve(p: string): Fixture {
  expect(existsSync(join(root, p)), `${p} is recorded`).toBe(true);
  const fx = json<Fixture>(p);
  expect(fx.request.method, p).toBe('GET');
  expect(fx.request.path, p).toMatch(/^\/v1\//);
  expect(fx.response.status === 200 || (fx.wall === true && fx.response.status === 402), `${p} answered`).toBe(true);
  return fx;
}

const core = serve(`${WALK}/settle-core.json`).response.body as { schema: string; rows: CoreRow[] };
const list = serve(`${WALK}/settle-rehearse.json`).response.body as { devnet: boolean; runs: { id: string; verdict: string; state: string }[] };
const rehearsal = (verdict: string): Rehearsal => {
  const fx = serve(`${WALK}/settle-rehearse.${verdict}.json`);
  const run = fx.response.body as Rehearsal;
  expect(list.runs.find((r) => r.id === run.id)?.verdict, `${fx.request.path} is a ${verdict} run of the rehearsal list`).toBe(verdict);
  expect(fx.request.path).toBe(`/v1/settle/rehearse/${run.id}`);
  return run;
};
const complete = rehearsal('complete');
const needsReview = rehearsal('needs_review');

// the light whose recorded reads prove a machine state (the coverage matrix is kept per light)
const LIGHT_OF: Record<string, string> = { listed: 'listed', hired: 'bought', delivered: 'delivered', settled: 'settled' };
const readsAt = (market: string, state: string): string[] =>
  cells.filter((c) => c.market === market && c.stage === LIGHT_OF[state] && c.dir === 'read' && c.fixture).map((c) => c.fixture!);
const coreRows = (market: string): CoreRow[] => core.rows.filter((r) => r.venue === market);
const onGrade = (r: CoreRow) => r.money_moves_on === 'grade';

/** the machine's path of one market: graded only where a settlement-core row of it moves money on a grade */
const pathOf = (market: string): string[] => ['listed', 'hired', 'delivered', ...(coreRows(market).some(onGrade) ? ['graded'] : []), 'settled'];

/** the reads that prove one step of one market today; none means the step is not walked */
function proofOf(market: string, state: string): string[] {
  if (state === 'graded') return coreRows(market).some(onGrade) ? [`${WALK}/settle-rehearse.complete.json`] : [];
  const reads = readsAt(market, state);
  if (state === 'settled' && !coreRows(market).length) return [];
  return reads;
}

/** one move of the walk: the machine must have it, or the walk stops with MoveRefused */
function move(from: string, to: string): void {
  if (!canMove(from, to)) throw new MoveRefused(from, to, nextStates(from));
}

const MARKETS = VENUES.map((v) => v.id).filter((id) => paths.rows.some((r) => r.market === id && (r.op === 'buy' || r.op === 'sell')));

describe('_SALE_WALK_IO_v1_ the sale walk of every market with a buy or sell row, through coord\'s machine, from recorded reads', () => {
  const realFetch = globalThis.fetch;
  beforeAll(() => { vi.stubGlobal('fetch', () => { throw new Error('the sale walk asks no network: every step is a recorded read'); }); });
  afterAll(() => { vi.stubGlobal('fetch', realFetch); });

  it('walks a market of VENUES only, and every market with a buy or sell row', () => {
    expect(MARKETS.length).toBeGreaterThan(0);
    expect(Object.keys(walked).sort()).toEqual([...MARKETS].sort());
  });

  it('the settlement table is coord\'s settlement core, and the rehearsal runs on the devnet', () => {
    expect(core.schema).toBe('taifoon.settlement.core.v1');
    expect(list.devnet).toBe(true);
    for (const r of [complete, needsReview]) { expect(r.devnet, r.id).toBe(true); expect(r.state, r.id).toBe('released'); }
  });

  for (const market of MARKETS) {
    describe(market, () => {
      const steps = pathOf(market);

      it(`every move of ${steps.join(' -> ')} is one the machine has`, () => {
        for (let i = 1; i < steps.length; i++) expect(() => move(steps[i - 1]!, steps[i]!), `${steps[i - 1]} -> ${steps[i]}`).not.toThrow();
      });

      it('a move the machine does not have throws MoveRefused, and sends nothing', async () => {
        expect(() => move('listed', 'delivered')).toThrow(MoveRefused);
        expect(() => move('hired', 'settled')).toThrow(MoveRefused);
        const seen: string[] = [];
        const t = { base: 'https://coord.example/v1', fetch: async (url: string) => { seen.push(url); return { ok: true, status: 200, json: async () => ({}) }; } };
        await expect(enterState(t, 'settled', {}, {}, 'listed')).rejects.toBeInstanceOf(MoveRefused);
        expect(seen).toEqual([]);
      });

      it('each walked step is served from the recorded read that proves it, and the pinned steps keep theirs', () => {
        const have = steps.filter((s) => proofOf(market, s).length > 0);
        for (const s of walked[market] ?? []) {
          expect(steps, `${market}: ${s} is still on the machine's path`).toContain(s);
          expect(proofOf(market, s).length, `${market}: ${s} lost its recorded read`).toBeGreaterThan(0);
        }
        for (const s of have) for (const p of proofOf(market, s)) serve(p);
        // a step newly proven is pinned too, so it cannot be lost later unseen
        expect(have, `${market}: the walked steps (update ${WALK}/walked.json when a step gains its read)`).toEqual(walked[market]);
      });

      if (steps.includes('graded')) {
        it('graded: the rehearsal is coord\'s devnet run of a grade-gated settlement row, graded then released', () => {
          const row = core.rows.find((r) => complete.grade_gate.core === `/v1/settle/core?venue=${r.venue}&network=${r.id.split('/')[1]}`);
          expect(row, `the settlement-core row ${complete.grade_gate.core} names`).toBeTruthy();
          expect(row!.money_moves_on).toBe('grade');
          expect(row!.gate).toMatch(/^grade_gated/);
          const ids = complete.steps.map((s) => s.step);
          expect(ids.indexOf('deliver')).toBeLessThan(ids.indexOf('grade'));
          expect(ids.indexOf('grade')).toBeLessThan(ids.indexOf('release'));
          expect(complete.steps.every((s) => s.ok)).toBe(true);
          expect(complete.receipt.conserved).toBe(true);
          move('delivered', 'graded');
          move('graded', 'settled');
        });
        it('graded, held for review: a needs_review run is released only through the machine\'s held_review state', () => {
          expect(needsReview.steps.map((s) => s.step)).toContain('grade');
          move('graded', 'held_review');
          move('held_review', 'settled');
          expect(() => move('held_review', 'graded')).toThrow(MoveRefused);
        });
      }

      for (const row of coreRows(market).filter((r) => !onGrade(r))) {
        it(`settled at ${row.money_moves_on} time (${row.id}): money moves on the ${row.money_moves_on}, not on a grade, so the machine goes delivered -> settled`, () => {
          expect(row.gate).toBe('not_grade_gated');
          move('delivered', 'settled');
        });
      }

      if (steps.includes('settled') && proofOf(market, 'settled').length) {
        it('settled names the market\'s settlement-core row(s): id, money_moves_on, gate, live', () => {
          const rows = coreRows(market).map((r) => ({ id: r.id, money_moves_on: r.money_moves_on, gate: r.gate, live: r.live ?? null }));
          expect(rows.length).toBeGreaterThan(0);
          for (const r of rows) {
            expect(r.id.startsWith(`${market}/`), r.id).toBe(true);
            expect(r.money_moves_on, r.id).toMatch(/^[a-z_]+$/);
            expect(r.gate, r.id).toMatch(/grade_gated/);
          }
        });
      }
    });
  }
});
