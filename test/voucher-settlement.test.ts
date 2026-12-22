import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { verifyVoucherNetwork, voucherSettlement, voucherStep, X402_XRPL_EVM_TESTNET_NETWORK, type ChainLog, type VoucherNetwork, type VoucherRead } from '../src/x402/index.js';

type Case = VoucherNetwork & VoucherRead;
const F = JSON.parse(readFileSync(new URL('./fixtures/x402/voucher-settlement.json', import.meta.url), 'utf8')) as Record<string, Case>;
const base = F['base-paid']!, xrpl = F['xrpl-paid']!, released = F['base-released']!;
const read = (c: Case, logs: readonly ChainLog[] = c.logs, o: Partial<Case> = {}) => voucherSettlement({ ...c, logs }, { ...c, ...o });
const hex = (n: bigint) => n.toString(16).padStart(64, '0');
const setWord = (l: ChainLog, i: number, v: string): ChainLog => ({ ...l, data: l.data.slice(0, 2 + i * 64) + v + l.data.slice(66 + i * 64) });
const edit = (c: Case, i: number, f: (l: ChainLog) => ChainLog) => c.logs.map((l, k) => (k === i ? f(l) : l));
const topic = (l: ChainLog, i: number, v: string): ChainLog => ({ ...l, topics: l.topics.map((t, k) => (k === i ? v : t)) });
const OTHER = `0x${'ab'.repeat(32)}`;

describe('voucherSettlement on recorded logs', () => {
  it('says paid when the vault recorded the payment of this claim', () => {
    expect(read(xrpl)).toMatchObject({ channel: 'open', payment: 'paid', settlementRecorded: true, charged: 50_000_000_000_000_000n, unlinkedTransfers: [] });
  });
  it('never takes a token transfer of the same amount as proof', () => {
    const s = read(base);
    expect(s).toMatchObject({ channel: 'closed', payment: 'redeemed', settlementRecorded: true, charged: 1_900_000n });
    expect(s.unlinkedTransfers).toHaveLength(1); expect(s.tx.paid).toBeNull(); expect(s.released).toBe(s.cap - s.charged);
  });
  it('lists two identical transfers of one block and proves neither', () => {
    const t = base.logs[2]!;
    const s = read(base, [...base.logs, { ...t, logIndex: '0xfff', transactionHash: OTHER }]);
    expect(s.payment).toBe('redeemed'); expect(s.unlinkedTransfers).toEqual([t.transactionHash, OTHER]);
  });
  it('reads a channel closed with no voucher as released in full', () => {
    const s = read(released);
    expect(s).toMatchObject({ channel: 'closed', payment: 'none', charged: 0n, claimId: null }); expect(s.released).toBe(s.cap);
  });
  it('keeps two vouchers of one channel apart', () => {
    const [open, first, pay, settle] = xrpl.logs as [ChainLog, ChainLog, ChainLog, ChainLog];
    const amount = BigInt(`0x${first.data.slice(-64)}`), o = setWord(open, 8, hex(amount * 3n)), later = (l: ChainLog, n: number): ChainLog => ({ ...l, blockNumber: `0x${(Number(xrpl.finalizedBlock) - 10 + n).toString(16)}`, logIndex: `0x${(100 + n).toString(16)}` });
    const second = later(topic(setWord(setWord(first, 5, hex(amount)), 6, hex(amount * 2n)), 2, OTHER), 10);
    const logs = [o, first, pay, settle, second], ask = (claimId?: string) => voucherSettlement({ ...xrpl, logs }, xrpl, claimId ? { claimId } : {});
    expect(ask(first.topics[2])).toMatchObject({ payment: 'paid', charged: amount, channelCharged: amount * 2n });
    expect(ask(OTHER)).toMatchObject({ payment: 'redeemed', settlementRecorded: false });
    expect(() => ask()).toThrow('name the claim'); expect(() => ask(`0x${'cd'.repeat(32)}`)).toThrow('not in these logs');
  });
  it.each<[string, () => unknown]>([
    ['another chain', () => voucherSettlement({ ...base, chainId: 1449000 }, base)],
    ['a log past the final block', () => voucherSettlement({ ...base, finalizedBlock: Number(base.finalizedBlock) - 1 }, base)],
    ['a log removed by a reorganisation', () => read(base, edit(base, 1, (l) => ({ ...l, removed: true })))],
    ['a repeated log', () => read(base, [...base.logs, base.logs[1]!])],
    ['a second settlement of the claim', () => read(xrpl, [...xrpl.logs, { ...xrpl.logs[3]!, logIndex: '0x9' }])],
    ['a second payment of the claim', () => read(xrpl, [...xrpl.logs, { ...xrpl.logs[2]!, logIndex: '0x9' }])],
    ['another ledger', () => read(base, base.logs, { ledger: base.asset })],
    ['a payment of another claim', () => read(xrpl, edit(xrpl, 2, (l) => topic(l, 1, OTHER)))],
    ['a payment of another channel', () => read(xrpl, edit(xrpl, 2, (l) => topic(l, 3, OTHER)))],
    ['a payment of another amount', () => read(xrpl, edit(xrpl, 2, (l) => setWord(l, 1, hex(1n))))],
    ['a payment before the redemption', () => read(xrpl, edit(xrpl, 2, (l) => ({ ...l, blockNumber: xrpl.logs[0]!.blockNumber, logIndex: '0x8' })))],
    ['a settlement of another claim', () => read(xrpl, edit(xrpl, 3, (l) => topic(l, 1, OTHER)))],
    ['a settlement before the payment', () => read(xrpl, edit(xrpl, 3, (l) => ({ ...l, blockNumber: xrpl.logs[1]!.blockNumber, logIndex: '0x8' })))],
    ['a redemption over the cap', () => read(xrpl, edit(xrpl, 0, (l) => setWord(l, 8, hex(1n))))],
    ['a closing that does not add up', () => read(base, edit(base, 4, (l) => setWord(l, 3, hex(7n))))],
    ['a closing before the redemption', () => read(base, edit(base, 4, (l) => ({ ...l, blockNumber: base.logs[0]!.blockNumber, logIndex: '0xfff' })))],
  ])('refuses %s', (_, f) => { expect(f).toThrow(RangeError); });
  it('proves nothing with a wrong vault, and lists nothing of a wrong asset', () => {
    expect(read(xrpl, xrpl.logs, { vault: base.asset }).payment).toBe('redeemed');
    expect(read(base, base.logs, { asset: xrpl.asset }).unlinkedTransfers).toEqual([]);
  });
});

describe('verifyVoucherNetwork', () => {
  const code = '0x6001', pin = '9e67b12fd8c58953460459cad7a6d4dd7d6d57594affce8206d1397c9c4db543', net: VoucherNetwork = { chainId: 1449000, ledger: xrpl.ledger, asset: xrpl.asset, vault: xrpl.vault!, codeSha256: Object.fromEntries([xrpl.ledger, xrpl.asset, xrpl.vault!].map((a) => [a, pin])) };
  const rpc = (o: { chain?: string; code?: string } = {}) => async (m: string) => (m === 'eth_chainId' ? o.chain ?? '0x161c28' : o.code ?? code);
  it('passes the pinned contracts on their chain', async () => { expect(await verifyVoucherNetwork(rpc(), net)).toEqual({ ok: true }); expect(X402_XRPL_EVM_TESTNET_NETWORK).toBe(`eip155:${xrpl.chainId}`); });
  it.each([
    ['wrong_chain', rpc({ chain: '0x2105' }), net], ['no_code', rpc({ code: '0x' }), net], ['code_differs', rpc({ code: '0x6002' }), net],
    ['code_not_pinned', rpc(), { ...net, codeSha256: {} }],
  ] as const)('answers %s', async (reason, r, n) => { expect(await verifyVoucherNetwork(r, n)).toMatchObject({ ok: false, reason }); });
});

describe('voucherStep', () => {
  const v = { amount: 5n, cap: 10n, redeemed: 5n, validBefore: 2000, now: 1000 };
  it.each([
    [{ grade: 'complete' }, 'redeem', 'passed', 'open', false], [{ grade: 'reject' }, 'release', 'rejected', 'none', false],
    [{ grade: 'reject', now: 1990 }, 'release', 'rejected', 'none', false],
    [{ grade: 'pending' }, 'hold', 'awaiting_grade', 'open', false], [{ grade: 'needs_review' }, 'hold', 'awaiting_review', 'open', false], [{ grade: 'failed' }, 'hold', 'grader_failed', 'open', false],
    [{ grade: 'pending', now: 1400 }, 'hold', 'awaiting_grade', 'open', true],
    [{ grade: 'pending', now: 1970 }, 'release', 'evaluation_timeout', 'open', true], [{ grade: 'needs_review', now: 1970 }, 'release', 'review_timeout', 'open', true],
    [{ grade: 'failed', now: 1970 }, 'release', 'grader_failed', 'open', true], [{ grade: 'complete', now: 1970 }, 'release', 'channel_expired', 'open', true],
    [{ grade: 'complete', now: 1969 }, 'redeem', 'passed', 'open', false], [{ grade: 'complete', amount: 6n }, 'release', 'over_cap', 'open', true],
  ] as const)('%o', (o, step, reason, sellerClaim, renew) => { expect(voucherStep({ ...v, ...o })).toEqual({ step, reason, sellerClaim, renew }); });
});
