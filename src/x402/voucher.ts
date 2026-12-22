/**
 * x402 batch settlement as Mastercard Agent Pay for Machines records it: a buyer opens a channel with a spending cap, signs one
 * voucher per call off chain, and the merchant redeems the voucher on the payment ledger. Pure: no key, no network call.
 *
 *   voucherSettlement(logs, o)   where one channel stands, read from its chain logs, with the transaction of each step
 *   voucherStep(o)               what to do with a signed voucher after the grade: redeem, hold or release
 *
 * An unredeemed voucher charges nobody, so the grade comes before the redemption.
 */
export type ChainLog = { address: string; topics: readonly string[]; data: string; blockNumber: string; transactionHash: string };
export type VoucherState = 'opened' | 'redeemed' | 'paid' | 'settled' | 'released';
export type VoucherSettlement = {
  state: VoucherState; channel: string; buyer: string; payee: string; cap: bigint; charged: bigint; released: bigint | null;
  validAfter: number; validBefore: number;
  tx: { opened: string; redeemed: string | null; paid: string | null; settled: string | null; closed: string | null };
};

const TOPIC = {
  opened: '0xdbcd76b326985e8527f60e08c026328b3b4491c86c8d459a49ef7a1ade5eb78a', redeemed: '0xe3de5c3755abd99a01530fd79b85708f309453f6d26eb9bb5dde4c14cd5f7175', paid: '0x49cda60dbe57076d765a8a9897b06311698d2e152ba52f7104432cdcb119c175', settled: '0xa9764607503e5c35a190b848ddd4b95766607a8db370eb9d105837532baaeff9', closed: '0x341276e440ed834ea7fbe0108f6fd3ab481dbd864942a05899d0d4c3728492ed',
  transfer: '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef',
} as const;

const word = (l: ChainLog, i: number): string => {
  const w = l.data.slice(2 + i * 64, 66 + i * 64);
  if (w.length !== 64) throw new RangeError(`log ${l.transactionHash} has no data word ${i}`);
  return w;
};
const uint = (l: ChainLog, i: number): bigint => BigInt(`0x${word(l, i)}`);
const addressAt = (l: ChainLog, i: number): string => `0x${word(l, i).slice(24)}`;
const same = (a: string | undefined, b: string): boolean => a?.toLowerCase() === b.toLowerCase();

/**
 * One channel with one redeemed voucher, or none. `ledger` and `asset` are the contracts you trust: a log of any other address is
 * ignored. The payment is the vault's own record (`vault`), or a transfer of exactly the charged amount to the payee in `asset`, no
 * earlier than the redemption. Pass logs of final blocks only; a repeated log or a second voucher throws.
 */
export function voucherSettlement(logs: readonly ChainLog[], o: { ledger: string; asset: string; vault?: string }): VoucherSettlement {
  const of = (topic: string, address: string): ChainLog[] => logs.filter((l) => same(l.topics[0], topic) && same(l.address, address));
  const one = (name: string, found: ChainLog[]): ChainLog | null => {
    if (found.length > 1) throw new RangeError(`${found.length} ${name} logs: pass the logs of one channel and one voucher`);
    return found[0] ?? null;
  };
  const opened = one('opened', of(TOPIC.opened, o.ledger));
  if (!opened) throw new RangeError('no opened log of this ledger');
  const channel = opened.topics[1]!;
  const redeemed = one('redeemed', of(TOPIC.redeemed, o.ledger).filter((l) => same(l.topics[1], channel)));
  const closed = one('closed', of(TOPIC.closed, o.ledger).filter((l) => same(l.topics[1], channel)));
  const cap = uint(opened, 8);
  const payee = addressAt(opened, 7);
  const charged = redeemed ? uint(redeemed, 7) : 0n;
  if (redeemed && (uint(redeemed, 6) > cap || !same(addressAt(redeemed, 3), payee))) throw new RangeError('the redemption does not fit its channel');
  const claim = redeemed?.topics[2] ?? null;
  const settled = claim ? one('settled', of(TOPIC.settled, o.ledger).filter((l) => same(l.topics[1], claim))) : null;
  const paid = redeemed && claim ? paymentOf(redeemed, claim) : null;
  function paymentOf(r: ChainLog, id: string): ChainLog | null {
    const own = o.vault ? one('paid', of(TOPIC.paid, o.vault).filter((l) => same(l.topics[1], id))) : null;
    if (own) return same(addressAt(own, 0), payee) && uint(own, 1) === charged ? own : null;
    return one('transfer', of(TOPIC.transfer, o.asset).filter((l) => same(l.topics[2]?.slice(26), payee.slice(2)) && uint(l, 0) === charged && BigInt(l.blockNumber) >= BigInt(r.blockNumber)));
  }
  const state: VoucherState = !redeemed ? (closed ? 'released' : 'opened') : !paid ? 'redeemed' : settled ? 'settled' : 'paid';
  return {
    state, channel, buyer: addressAt(opened, 3), payee, cap, charged, released: closed ? uint(closed, 3) : null,
    validAfter: Number(uint(opened, 9)), validBefore: Number(uint(opened, 10)),
    tx: { opened: opened.transactionHash, redeemed: redeemed?.transactionHash ?? null, paid: paid?.transactionHash ?? null, settled: settled?.transactionHash ?? null, closed: closed?.transactionHash ?? null },
  };
}

export type VoucherStep = { step: 'redeem' | 'hold' | 'release'; reason: 'passed' | 'rejected' | 'awaiting_grade' | 'expired' | 'over_cap' };

/** The step after a grade. Only `complete` redeems; an open grade holds until `marginSeconds` before the channel ends, then releases. */
export function voucherStep(o: {
  verdict: 'complete' | 'reject' | 'needs_review' | null; amount: bigint; cap: bigint; redeemed: bigint; validBefore: number; now: number; marginSeconds?: number;
}): VoucherStep {
  if (o.amount <= 0n || o.redeemed + o.amount > o.cap) return { step: 'release', reason: 'over_cap' };
  if (o.verdict === 'reject') return { step: 'release', reason: 'rejected' };
  if (o.now >= o.validBefore - (o.marginSeconds ?? 30)) return { step: 'release', reason: 'expired' };
  return o.verdict === 'complete' ? { step: 'redeem', reason: 'passed' } : { step: 'hold', reason: 'awaiting_grade' };
}
