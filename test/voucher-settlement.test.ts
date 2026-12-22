import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { voucherSettlement, voucherStep, type ChainLog } from '../src/x402/index.js';

type Case = { ledger: string; asset: string; logs: ChainLog[] };
const F = JSON.parse(readFileSync(new URL('./fixtures/x402/voucher-settlement.json', import.meta.url), 'utf8')) as Record<string, Case>;
const base = F['base-paid']!, xrpl = F['xrpl-paid']!, released = F['base-released']!;
const vault = xrpl.logs.find((l) => l.address !== xrpl.ledger)!.address;
const read = (c: Case, logs = c.logs, v?: string) => voucherSettlement(logs, { ledger: c.ledger, asset: c.asset, ...(v ? { vault: v } : {}) });

describe('voucher settlement, from recorded chain logs', () => {
  it('follows a Base mainnet voucher to its exact USDC transfer', () => {
    const s = read(base);
    expect(s).toMatchObject({ state: 'settled', charged: 1_900_000n });
    expect(s.cap).toBeGreaterThanOrEqual(s.charged); expect(s.released).toBe(s.cap - s.charged);
    expect(new Set(Object.values(s.tx)).size).toBe(5);
  });
  it('follows a testnet voucher to the vault’s own payment record', () => {
    expect(read(xrpl, xrpl.logs, vault)).toMatchObject({ state: 'settled', charged: 50_000_000_000_000_000n });
  });
  it('reads a channel closed with no voucher as released in full', () => {
    const s = read(released);
    expect(s).toMatchObject({ state: 'released', charged: 0n }); expect(s.released).toBe(s.cap);
  });
  it('never says paid without the payment', () => {
    const cut = base.logs.filter((l) => l.address.toLowerCase() !== base.asset.toLowerCase());
    expect(read(base, cut).state).toBe('redeemed');
    const pay = base.logs.find((l) => l.address.toLowerCase() === base.asset.toLowerCase())!;
    for (const bad of [{ ...pay, address: base.ledger }, { ...pay, data: `0x${(1_899_999n).toString(16).padStart(64, '0')}` }, { ...pay, blockNumber: '0x1' }]) expect(read(base, [...cut, bad]).state).toBe('redeemed');
    expect(read(xrpl).state).toBe('redeemed');
  });
  it('refuses another ledger and a repeated log', () => {
    expect(() => voucherSettlement(base.logs, { ledger: base.asset, asset: base.asset })).toThrow(RangeError);
    expect(() => read(base, [...base.logs, base.logs[1]!])).toThrow(RangeError);
  });
});

describe('the step after the grade', () => {
  const v = { amount: 5n, cap: 10n, redeemed: 5n, validBefore: 1000, now: 900 };
  it.each([
    [{ verdict: 'complete' as const }, 'redeem', 'passed'], [{ verdict: 'reject' as const }, 'release', 'rejected'],
    [{ verdict: 'needs_review' as const }, 'hold', 'awaiting_grade'], [{ verdict: null }, 'hold', 'awaiting_grade'],
    [{ verdict: 'needs_review' as const, now: 970 }, 'release', 'expired'], [{ verdict: 'complete' as const, now: 970 }, 'release', 'expired'],
    [{ verdict: 'complete' as const, amount: 6n }, 'release', 'over_cap'], [{ verdict: 'complete' as const, amount: 0n }, 'release', 'over_cap'],
  ])('%o', (o, step, reason) => { expect(voucherStep({ ...v, ...o })).toEqual({ step, reason }); });
});
