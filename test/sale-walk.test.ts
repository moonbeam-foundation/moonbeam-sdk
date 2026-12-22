// One sale walked with the machine's own calls: listed -> hired -> delivered -> graded -> settled. The moves, the refusals and the ACP
// mapping are read from the generated table and the ACP tables; fetch is mocked at the transport, nothing is sent.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ESCROW_RANK, WORK_RANK, ACP_STAGES } from '../src/acp/transitions.js';
import { MOVES, MoveRefused, RailRefused, SETTLE_RAILS, STATES, canMove, enterState, hire, nextStates, paymentOpAt, settleRails, stateOf } from '../src/market/index.js';
import type { OnboardTransport } from '../src/onboard/index.js';
// @ts-expect-error: a plain ES module shared with the generator
import { buildStates } from '../scripts/states-lib.mjs';

const machine = JSON.parse(readFileSync(join(__dirname, '..', 'scripts/coord-lang/commerce-machine.public.json'), 'utf8')) as { states: unknown[]; moves: unknown[]; rails: { id: string; state: string }[]; card_ops: { state: string; op: string }[] };

const transport = (answer: [number, unknown] = [200, { ok: true }], apiKey?: string) => {
  const seen: Array<{ url: string; method: string; body: unknown }> = [];
  const t: OnboardTransport = { base: 'https://coord.example/v1', ...(apiKey ? { apiKey } : {}), fetch: async (url, init) => {
    seen.push({ url, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined });
    return { ok: answer[0] >= 200 && answer[0] < 300, status: answer[0], json: async () => answer[1] };
  } };
  return { t, seen };
};

describe('the machine\'s moves', () => {
  it('walks the sale: listed -> hired -> delivered -> graded -> settled', () => {
    const walk = ['listed', 'hired', 'delivered', 'graded', 'settled'];
    for (let i = 1; i < walk.length; i++) expect(canMove(walk[i - 1]!, walk[i]!)).toBe(true);
  });
  it('refuses a move the machine does not have', () => {
    expect(canMove('listed', 'hired')).toBe(true);
    expect(canMove('listed', 'settled')).toBe(false);
    expect(nextStates('listed')).toContain('hired');
    expect(nextStates('listed')).not.toContain('settled');
  });
  it('is the vendored machine\'s states and moves, one for one', () => {
    expect(STATES.length).toBe(machine.states.length);
    expect(MOVES.length).toBe(machine.moves.length);
    expect(buildStates(machine).moves).toEqual(MOVES.map((m) => ({ from: m.from, to: m.to })));
  });
  it('gives each state the call that enters it, from the machine', () => {
    expect(stateOf('hired').move).toEqual({ method: 'POST', path: '/v1/exchanges/:edge_id/call' });
    expect(stateOf('settled').move).toEqual({ method: 'POST', path: '/v1/settle' });
  });
});

describe('enterState', () => {
  it('refuses settled from listed with a RangeError naming the refused move and the moves it allows', async () => {
    const { t, seen } = transport();
    const err = await enterState(t, 'settled', {}, {}, 'listed').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RangeError);
    expect(err).toBeInstanceOf(MoveRefused);
    expect(err).toMatchObject({ from: 'listed', to: 'settled', next: nextStates('listed') });
    expect(seen).toHaveLength(0);
  });
  it('sends the entering call of a legal move', async () => {
    const { t, seen } = transport([200, { ok: true }]);
    const r = await enterState(t, 'hired', { edge_id: 'e 1' }, { class: 'summarize', task: 'x' }, 'listed');
    expect(seen).toEqual([{ url: 'https://coord.example/v1/exchanges/e%201/call', method: 'POST', body: { class: 'summarize', task: 'x' } }]);
    expect(r.status).toBe(200);
  });
  it('answers a refusal by Moonbeam as its status and body', async () => {
    const { t } = transport([409, { ok: false, code: 'closed' }]);
    expect(await enterState(t, 'hired', { edge_id: 'e' }, {})).toMatchObject({ status: 409, body: { code: 'closed' } });
  });
});

describe('_SETTLE_RAILS_v1_ how a sale is paid', () => {
  const wired = machine.rails.filter((r) => r.state === 'wired').map((r) => r.id);
  const closed = machine.rails.filter((r) => r.state !== 'wired').map((r) => r.id);
  it('has the machine\'s rails, in its order, with their state', () => {
    expect(SETTLE_RAILS).toEqual(machine.rails.map((r) => ({ id: r.id, state: r.state })));
    expect(settleRails({ only: 'wired' }).map((r) => r.id)).toEqual(wired);
    expect(settleRails()).toHaveLength(machine.rails.length);
  });
  it('a card is authorized, held through the grade and captured at settled, as the machine says', () => {
    for (const s of STATES) expect(paymentOpAt('card-token', s.id)).toBe(machine.card_ops.find((c) => c.state === s.id)?.op ?? 'none');
    expect(['hired', 'delivered', 'graded', 'settled'].map((s) => paymentOpAt('card-token', s))).toEqual(['authorize', 'hold', 'hold', 'capture']);
  });
  it('every other rail moves the money once, at settled', () => {
    for (const r of machine.rails.filter((x) => x.id !== 'card-token'))
      expect(STATES.filter((s) => paymentOpAt(r.id, s.id) !== 'none').map((s) => [s.id, paymentOpAt(r.id, s.id)])).toEqual([['settled', 'settle']]);
  });
  it('refuses a rail or a state the machine does not have', () => {
    expect(() => paymentOpAt('cash', 'settled')).toThrow(/unknown pay rail/);
    expect(() => paymentOpAt('card-token', 'nowhere')).toThrow(/unknown state/);
  });
  it('a sale on a rail that is not wired is refused before anything is sent', async () => {
    expect(closed.length).toBeGreaterThan(0);
    for (const rail of closed) {
      const { t, seen } = transport();
      const err = await enterState(t, 'hired', { edge_id: 'e' }, {}, 'listed', { rail }).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(RailRefused);
      expect(err).toMatchObject({ rail, state: machine.rails.find((r) => r.id === rail)!.state, wired });
      expect(seen).toHaveLength(0);
    }
  });
  it('a sale on a wired rail sends the entering call', async () => {
    for (const rail of wired) {
      const { t, seen } = transport();
      expect((await enterState(t, 'hired', { edge_id: 'e' }, {}, 'listed', { rail })).status).toBe(200);
      expect(seen).toHaveLength(1);
    }
  });
});

describe('market.hire', () => {
  it('posts to /exchanges/:edge_id/call and returns the meter line, the delivery and the sale id', async () => {
    const { t, seen } = transport([200, { ok: true, meter_line: { n: 1 }, delivery: { text: 'd' }, sale: { id: 'sale-7' } }], 'k');
    const h = await hire(t, 'edge-9', { class: 'summarize', task: 'summarize this' });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toEqual({ url: 'https://coord.example/v1/exchanges/edge-9/call', method: 'POST', body: { class: 'summarize', task: 'summarize this' } });
    expect(h).toMatchObject({ meter_line: { n: 1 }, delivery: { text: 'd' }, saleId: 'sale-7' });
  });
  it('refuses without a key, before any call', async () => {
    const { t, seen } = transport();
    await expect(hire(t, 'edge-9', { class: 'summarize', task: 'x' })).rejects.toThrow(/MOONBEAM_API_KEY/);
    expect(seen).toHaveLength(0);
  });
});

/**
 * The ACP walks of one side: for each status that has a stage, the walk that ends in it. It takes the statuses below its rank in
 * rank order, plus itself; statuses that share its rank are alternatives, so they are not on its walk. Each walk, mapped through
 * ACP_STAGES, is a sequence of stages that must be legal in order.
 */
const walksOf = (rank: Record<string, number>, side: 'work' | 'escrow'): string[][] => {
  const stageOf = (s: string) => (ACP_STAGES as Record<string, string | undefined>)[`${side}:${s}`];
  const ends = Object.keys(rank).filter((s) => stageOf(s) !== undefined);
  return ends.map((end) =>
    Object.keys(rank)
      .filter((s) => (rank[s]! < rank[end]!) || s === end)
      .sort((a, b) => rank[a]! - rank[b]!)
      .map(stageOf)
      .filter((x): x is string => x !== undefined));
};

describe('the ACP mapping', () => {
  it('maps every ACP status with a stage to a state of the machine', () => {
    for (const stage of Object.values(ACP_STAGES)) expect(() => stateOf(stage!)).not.toThrow();
  });
  it('every work walk maps onto a legal walk of the sale', () => {
    const walks = walksOf(WORK_RANK, 'work');
    expect(walks.length).toBeGreaterThan(0);
    for (const walk of walks) for (let i = 1; i < walk.length; i++) expect([walk[i - 1], walk[i], canMove(walk[i - 1]!, walk[i]!)]).toEqual([walk[i - 1], walk[i], true]);
  });
  it('every escrow walk maps onto a legal walk of the sale', () => {
    const walks = walksOf(ESCROW_RANK, 'escrow');
    expect(walks.length).toBeGreaterThan(0);
    for (const walk of walks) for (let i = 1; i < walk.length; i++) expect([walk[i - 1], walk[i], canMove(walk[i - 1]!, walk[i]!)]).toEqual([walk[i - 1], walk[i], true]);
  });
});
