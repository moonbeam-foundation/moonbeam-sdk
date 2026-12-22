/**
 * x402 batch settlement: a buyer opens a channel with a spending cap, signs one voucher per call off chain, and the merchant redeems
 * the voucher on the payment ledger. Three facts stay apart: the channel (open or closed), the payment (did money move) and the grade
 * (was the work accepted). A passing grade is never a payment. No key here, and nothing is sent.
 *
 *   verifyVoucherNetwork(rpc, network)   the chain id and the code of each contract, before any log is read
 *   voucherSettlement(read, network)     one voucher of one channel, from final logs; contradictory logs throw
 *   voucherStep(o)                       redeem, hold or release, and whether the seller's claim stays open
 */
export type Hex = `0x${string}`;
export type VoucherNetwork = {
  chainId: number; ledger: Hex; asset: Hex; vault?: Hex;
  /** sha-256 of each contract's runtime code, by address; verifyVoucherNetwork refuses a contract without one */
  codeSha256?: Readonly<Record<string, string>>;
};
export type ChainLog = {
  address: string; topics: readonly string[]; data: string; blockNumber: string; logIndex: string; transactionHash: string; removed?: boolean;
};
export type VoucherRead = { chainId: number; finalizedBlock: number | bigint; logs: readonly ChainLog[] };
/** `none` no voucher redeemed · `redeemed` redeemed, payment not proven · `paid` the vault recorded the payment of this claim */
export type PaymentState = 'none' | 'redeemed' | 'paid';
export type VoucherSettlement = {
  chainId: number; channelId: string; claimId: string | null; buyer: string; payee: string;
  channel: 'open' | 'closed'; payment: PaymentState; settlementRecorded: boolean;
  /** `charged` is this voucher's amount; `channelCharged` is every redeemed voucher of the channel together */
  cap: bigint; charged: bigint; channelCharged: bigint; released: bigint | null; validAfter: number; validBefore: number;
  /** token transfers of the charged amount to the payee after the redemption. They name no claim, so they prove nothing. */
  unlinkedTransfers: readonly string[];
  tx: { opened: string; redeemed: string | null; paid: string | null; settled: string | null; closed: string | null };
};

/** XRPL EVM testnet as a CAIP-2 network id. */
export const X402_XRPL_EVM_TESTNET_NETWORK = 'eip155:1449000' as const;

const TOPIC = {
  opened: '0xdbcd76b326985e8527f60e08c026328b3b4491c86c8d459a49ef7a1ade5eb78a', redeemed: '0xe3de5c3755abd99a01530fd79b85708f309453f6d26eb9bb5dde4c14cd5f7175', paid: '0x49cda60dbe57076d765a8a9897b06311698d2e152ba52f7104432cdcb119c175', settled: '0xa9764607503e5c35a190b848ddd4b95766607a8db370eb9d105837532baaeff9', closed: '0x341276e440ed834ea7fbe0108f6fd3ab481dbd864942a05899d0d4c3728492ed',
  transfer: '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef',
} as const;

const fail = (why: string): never => { throw new RangeError(`voucher logs refused: ${why}`); };
const word = (l: ChainLog, i: number): string => {
  const w = l.data.slice(2 + i * 64, 66 + i * 64);
  return /^[0-9a-f]{64}$/i.test(w) ? w : fail(`${l.transactionHash} has no data word ${i}`);
};
const uint = (l: ChainLog, i: number): bigint => BigInt(`0x${word(l, i)}`);
const addressAt = (l: ChainLog, i: number): string => `0x${word(l, i).slice(24)}`.toLowerCase();
const same = (a: string | undefined, b: string | undefined): boolean => a !== undefined && b !== undefined && a.toLowerCase() === b.toLowerCase();
const before = (a: ChainLog, b: ChainLog): boolean => {
  const x = BigInt(a.blockNumber), y = BigInt(b.blockNumber);
  return x < y || (x === y && BigInt(a.logIndex) < BigInt(b.logIndex));
};

/** Pass every log of one channel. A channel with several redeemed vouchers needs the `claimId` of the one you ask about. */
export function voucherSettlement(read: VoucherRead, network: VoucherNetwork, o: { claimId?: string } = {}): VoucherSettlement {
  if (read.chainId !== network.chainId) fail(`read on chain ${read.chainId}, configured for ${network.chainId}`);
  const seen = new Set<string>();
  for (const l of read.logs) {
    if (l.removed) fail(`${l.transactionHash} was removed by a reorganisation`);
    if (BigInt(l.blockNumber) > BigInt(read.finalizedBlock)) fail(`${l.transactionHash} is not final`);
    const id = `${BigInt(l.blockNumber)}:${BigInt(l.logIndex)}`;
    if (seen.has(id)) fail(`log ${id} is there twice`);
    seen.add(id);
  }
  const at = (topic: string, address: string | undefined): ChainLog[] => read.logs.filter((l) => same(l.topics[0], topic) && same(l.address, address));
  const one = (name: string, found: ChainLog[]): ChainLog | null => (found.length > 1 ? fail(`${found.length} ${name} events`) : found[0] ?? null);

  const opened = one('opened', at(TOPIC.opened, network.ledger)) ?? fail('no channel opened on this ledger');
  const channelId = opened.topics[1]!;
  const closed = one('closed', at(TOPIC.closed, network.ledger));
  const cap = uint(opened, 8), payee = addressAt(opened, 7), buyer = addressAt(opened, 3);
  const redemptions = at(TOPIC.redeemed, network.ledger).sort((a, b) => (before(a, b) ? -1 : 1));
  let channelCharged = 0n;
  for (const l of redemptions) {
    if (!same(l.topics[1], channelId)) fail('a redemption is of another channel');
    if (!before(opened, l)) fail('redeemed before the channel opened');
    if (addressAt(l, 1) !== buyer || addressAt(l, 3) !== payee) fail('a redemption names another buyer or payee');
    if (uint(l, 7) === 0n || uint(l, 5) !== channelCharged || channelCharged + uint(l, 7) !== uint(l, 6) || uint(l, 6) > cap) fail('the redeemed amounts do not fit the cap');
    channelCharged = uint(l, 6);
  }
  const claims = redemptions.map((l) => l.topics[2]!.toLowerCase());
  if (new Set(claims).size !== claims.length) fail('one claim is redeemed twice');
  const wanted = o.claimId?.toLowerCase();
  if (wanted ? !claims.includes(wanted) : claims.length > 1) fail(wanted ? 'the claim is not in these logs' : `${claims.length} vouchers: name the claim`);
  const redeemed = wanted ? redemptions[claims.indexOf(wanted)]! : redemptions[0] ?? null;
  const claimId = redeemed?.topics[2] ?? null;
  const ofClaim = (name: string, found: ChainLog[], channelTopic: number): ChainLog | null => {
    if (found.some((l) => !claims.includes(l.topics[1]!.toLowerCase()) || !same(l.topics[channelTopic], channelId))) fail(`a ${name} event is of another claim`);
    return one(name, found.filter((l) => same(l.topics[1], claimId!)));
  };
  const paid = ofClaim('paid', at(TOPIC.paid, network.vault), 3);
  const settled = ofClaim('settled', at(TOPIC.settled, network.ledger), 2);
  const charged = redeemed ? uint(redeemed, 7) : 0n;
  if (paid && redeemed) {
    if (!before(redeemed, paid)) fail('paid before the redemption');
    if (addressAt(paid, 0) !== payee || uint(paid, 1) !== charged) fail('the payment differs from the redemption');
  }
  if (settled && redeemed && !before(paid ?? redeemed, settled)) fail('settled before the payment');
  if (closed) {
    if (!same(closed.topics[1], channelId)) fail('the closing is of another channel');
    if ([opened, ...redemptions].some((l) => !before(l, closed))) fail('used after the channel closed');
    if (uint(closed, 2) !== channelCharged || channelCharged + uint(closed, 3) !== cap) fail('the closing does not add up to the cap');
  }
  const unlinked = redeemed && !paid
    ? at(TOPIC.transfer, network.asset).filter((l) => l.topics.length === 3 && same(l.topics[2]!.slice(26), payee.slice(2)) && uint(l, 0) === charged && before(redeemed, l)) : [];
  return {
    chainId: read.chainId, channelId, claimId, buyer, payee, channel: closed ? 'closed' : 'open', payment: paid ? 'paid' : redeemed ? 'redeemed' : 'none',
    settlementRecorded: settled !== null, cap, charged, channelCharged, released: closed ? uint(closed, 3) : null,
    validAfter: Number(uint(opened, 9)), validBefore: Number(uint(opened, 10)), unlinkedTransfers: unlinked.map((l) => l.transactionHash),
    tx: { opened: opened.transactionHash, redeemed: redeemed?.transactionHash ?? null, paid: paid?.transactionHash ?? null, settled: settled?.transactionHash ?? null, closed: closed?.transactionHash ?? null },
  };
}

export type VoucherRpc = (method: string, params: readonly unknown[]) => Promise<unknown>;
export type NetworkCheck = { ok: true } | { ok: false; reason: 'wrong_chain' | 'no_code' | 'code_not_pinned' | 'code_differs'; address?: string };

/** Asks the node for its chain id and the code of the ledger, the asset and the vault, and compares each with the pinned digest. */
export async function verifyVoucherNetwork(rpc: VoucherRpc, network: VoucherNetwork): Promise<NetworkCheck> {
  if (Number(await rpc('eth_chainId', [])) !== network.chainId) return { ok: false, reason: 'wrong_chain' };
  const pins = new Map(Object.entries(network.codeSha256 ?? {}).map(([a, h]) => [a.toLowerCase(), h.toLowerCase().replace(/^0x/, '')]));
  for (const address of [network.ledger, network.asset, ...(network.vault ? [network.vault] : [])]) {
    const code = await rpc('eth_getCode', [address, 'finalized']);
    if (typeof code !== 'string' || !/^0x(?:[0-9a-f]{2})+$/i.test(code)) return { ok: false, reason: 'no_code', address };
    const pin = pins.get(address.toLowerCase());
    if (!pin) return { ok: false, reason: 'code_not_pinned', address };
    const bytes = Uint8Array.from(code.slice(2).match(/../g)!, (h) => parseInt(h, 16));
    const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
    if (digest !== pin) return { ok: false, reason: 'code_differs', address };
  }
  return { ok: true };
}

/** `pending` the grader has not answered · `failed` the grader could not answer · the rest are its verdicts */
export type GradeStatus = 'complete' | 'reject' | 'needs_review' | 'pending' | 'failed';
export type VoucherStep = {
  step: 'redeem' | 'hold' | 'release';
  reason: 'passed' | 'rejected' | 'awaiting_grade' | 'awaiting_review' | 'grader_failed' | 'evaluation_timeout' | 'review_timeout' | 'channel_expired' | 'over_cap';
  /** `open`: the work was not rejected and the seller is unpaid; a later pass needs a new authorization from the buyer */
  sellerClaim: 'none' | 'open';
  /** ask the buyer for a new authorization now, before this one ends */
  renew: boolean;
};

/**
 * What to do with a signed voucher. Only `complete` redeems, and only `reject` ends the seller's claim. A slow or failed grade is not
 * a rejection: the hold asks for a renewal inside `renewSeconds` (default 600) and at the cutoff, `marginSeconds` (default 30) before
 * the channel ends, the voucher is let go with the claim still open.
 */
export function voucherStep(o: {
  grade: GradeStatus; amount: bigint; cap: bigint; redeemed: bigint; validBefore: number; now: number; marginSeconds?: number; renewSeconds?: number;
}): VoucherStep {
  const end = (reason: VoucherStep['reason'], sellerClaim: VoucherStep['sellerClaim']): VoucherStep => ({ step: 'release', reason, sellerClaim, renew: sellerClaim === 'open' });
  if (o.grade === 'reject') return end('rejected', 'none');
  if (o.amount <= 0n || o.redeemed < 0n || o.redeemed + o.amount > o.cap) return end('over_cap', 'open');
  const left = o.validBefore - (o.marginSeconds ?? 30) - o.now;
  if (left <= 0) return end(({ complete: 'channel_expired', pending: 'evaluation_timeout', needs_review: 'review_timeout', failed: 'grader_failed' } as const)[o.grade], 'open');
  if (o.grade === 'complete') return { step: 'redeem', reason: 'passed', sellerClaim: 'open', renew: false };
  return { step: 'hold', reason: ({ pending: 'awaiting_grade', needs_review: 'awaiting_review', failed: 'grader_failed' } as const)[o.grade], sellerClaim: 'open', renew: left <= (o.renewSeconds ?? 600) };
}
