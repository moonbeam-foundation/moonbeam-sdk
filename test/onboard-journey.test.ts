// A new developer's first two calls, replayed from the layer's answers (test/fixtures/layer/onboard-2026-12-09.json): a free key in
// one call (nothing paid, nothing signed, no key sent), then the 402 quote of the plan door that a wallet signs.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { MarketError, planOffers, register } from '../src/market/index.js';
import { subscribe, subscribePlan } from '../src/x402/index.js';
import type { OnboardTransport } from '../src/onboard/index.js';

type Fx = { name: string; request: { method: string; path: string; body?: unknown }; response: { status: number; body: Record<string, unknown> } };
const FX = (JSON.parse(readFileSync(new URL('./fixtures/layer/onboard-2026-12-09.json', import.meta.url), 'utf8')) as { fixtures: Fx[] }).fixtures;
const fx = (name: string) => FX.find((f) => f.name === name)!;
function replay(f: Fx, apiKey?: string) {
  const seen: { url: string; method: string; headers: Record<string, string>; body: unknown }[] = [];
  const t: OnboardTransport = { base: 'https://api.example/v1', ...(apiKey ? { apiKey } : {}),
    fetch: async (url, init) => {
      seen.push({ url, method: init?.method ?? 'GET', headers: (init?.headers ?? {}) as Record<string, string>, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return { ok: f.response.status < 300, status: f.response.status, json: async () => f.response.body };
    } };
  return { t, seen };
}

describe('register: the free key', () => {
  it('posts /register with no payment and no key, and returns the live key and the tenant', async () => {
    const f = fx('register-key');
    const { t, seen } = replay(f, 'a-key-already-held');
    const r = await register(t);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ method: f.request.method, url: 'https://api.example/v1/register', body: f.request.body });
    expect(seen[0]!.headers['x-api-key']).toBeUndefined();
    expect(r).toMatchObject({ key: 'io-replay-live-key', sandboxKey: 'io-replay-sandbox-key', tenantId: 'tn_io_replay' });
  });
  it('a second free key the same day is refused with the layer\'s code and the way to recover', async () => {
    const { t } = replay(fx('register-twice'));
    const e = await register(t).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(MarketError);
    expect((e as MarketError).status).toBe(429);
    expect(JSON.stringify((e as MarketError).body)).toContain('recover');
  });
});

describe('subscribe: the plan door answers a 402 a wallet can sign', () => {
  it('returns the Base entry of the quote, pays nothing, and planOffers reads the same plans', async () => {
    const f = fx('subscribe-keyless');
    const { t, seen } = replay(f);
    const r = await subscribe(t, subscribePlan({ usdc: 1 }));
    expect(r.status).toBe(402);
    expect(r.refusal).toBeNull();
    expect(r.accept).toMatchObject({ scheme: 'exact', network: 'eip155:8453', amount: (f.response.body.offer as { units: string }).units });
    expect(seen[0]).toMatchObject({ method: 'POST', url: 'https://api.example/v1/access/subscribe', body: f.request.body });
    const offers = await planOffers(replay(f).t);
    const monthly = (f.response.body.monthly as { plans: { plan: string; usdc: number }[] }).plans;
    expect(offers.plans.map((p) => [p.plan, p.usdc])).toEqual(monthly.map((p) => [p.plan, p.usdc]));
  });
});
