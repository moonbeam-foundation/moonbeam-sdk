// The plan gate as the SDK meets it, replayed from the layer's own answers (test/fixtures/layer/plans-required-2026-12-01.json): the
// plans are offered on the keyless 402 with the terms a wallet signs; the list step is refused without a key (before any call) and on
// a free key (403 plan_required), and a plan key passes the gate. Moonbeam's site answers the same reason for list, adopt and run.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { MarketError, keyStanding, listOn, planOffers } from '../src/market/index.js';
import type { OnboardTransport } from '../src/onboard/index.js';

type Fx = { name: string; request: { method: string; path: string; key: 'none' | 'free' | 'plan'; body?: unknown }; response: { status: number; body: Record<string, unknown> } };
const FX = (JSON.parse(readFileSync(new URL('./fixtures/layer/plans-required-2026-12-01.json', import.meta.url), 'utf8')) as { fixtures: Fx[] }).fixtures;
const fx = (name: string) => FX.find((f) => f.name === name)!;
const KEY = { none: undefined, free: 'io-replay-key-free', plan: 'io-replay-key-plan' } as const;
function replay(f: Fx) {
  const seen: { url: string; method: string; key: string | undefined; body: unknown }[] = [];
  const apiKey = KEY[f.request.key];
  const t: OnboardTransport = { base: 'https://api.example/v1', ...(apiKey ? { apiKey } : {}),
    fetch: async (url, init) => {
      const h = (init?.headers ?? {}) as Record<string, string>;
      seen.push({ url, method: init?.method ?? 'GET', key: h['x-api-key'], body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return { ok: f.response.status < 300, status: f.response.status, json: async () => f.response.body };
    } };
  return { t, seen };
}
const REF = '8453:1170141';

describe('the plans can be bought: the keyless quote', () => {
  it('planOffers reads every plan and the networks from the live 402, sending no key', async () => {
    const f = fx('subscribe-keyless');
    expect(f.response.status).toBe(402);
    const { t, seen } = replay(f);
    const r = await planOffers(t);
    const monthly = (f.response.body.monthly as { plans: { plan: string; usdc: number }[] }).plans;
    expect(r.plans.map((p) => [p.plan, p.usdc])).toEqual(monthly.map((p) => [p.plan, p.usdc]));
    expect(r.plans.length).toBeGreaterThan(0);
    expect(r.networks).toContain('eip155:8453');
    expect(seen[0]).toMatchObject({ method: 'POST', url: 'https://api.example/v1/access/subscribe', key: undefined, body: {} });
  });
  it('on a key the same door names the plan\'s terms to sign: a Base USDC offer at the plan\'s price, nothing paid', () => {
    const f = fx('subscribe-free-key');
    expect(f.response.status).toBe(402);
    const offer = f.response.body.offer as { id: string; units: string };
    const base = (f.response.body.accepts as { network: string; amount: string; scheme: string }[]).find((a) => a.network === 'eip155:8453');
    expect(base).toMatchObject({ scheme: 'exact', amount: offer.units });
    expect(offer.id).toMatch(/^builder-/);
  });
});

describe('the plans are required: the list step', () => {
  it('without a key the SDK refuses before any call, as the layer does (401)', async () => {
    expect(fx('list-keyless').response.status).toBe(401);
    const { t, seen } = replay(fx('list-keyless'));
    await expect(listOn(t, REF, ['erc8004'])).rejects.toMatchObject({ status: 401, code: 'key_required' });
    expect(seen).toHaveLength(0);
  });
  it('a free key holds no plan, and listing on it is 403 plan_required', async () => {
    const standing = await keyStanding(replay(fx('key-free')).t);
    expect(standing.plan).toMatchObject({ free_agreement: true });
    const { t, seen } = replay(fx('list-free-key'));
    const e = await listOn(t, REF, ['erc8004']).catch((x) => x);
    expect(e).toBeInstanceOf(MarketError); expect(e).toMatchObject({ status: 403, code: 'plan_required' });
    expect(seen[0]).toMatchObject({ method: 'POST', url: 'https://api.example/v1/list', key: KEY.free, body: { agent: REF, markets: ['erc8004'] } });
  });
  it('a plan key passes the gate: whatever the list step answers next, it is never plan_required', async () => {
    const standing = await keyStanding(replay(fx('key-plan')).t);
    expect(standing.plan).toMatchObject({ active: true });
    expect(standing.plan?.free_agreement).toBeUndefined();
    const e = await listOn(replay(fx('list-plan-key')).t, REF, ['erc8004']).catch((x) => x);
    expect(e instanceof MarketError ? e.code : 'ok').not.toBe('plan_required');
  });
  it('the fixtures carry only test addresses and no key', () => {
    const text = JSON.stringify(FX);
    for (const a of new Set(text.match(/0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/g) ?? [])) expect(/^0x(\d\d)\1{19}$/.test(a), a).toBe(true);
    expect(text).not.toMatch(new RegExp(['tfr', '[a-z]+', '[A-Za-z0-9]{8,}'].join('_')));
  });
});
