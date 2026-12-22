// A voucher of an x402 batch-settlement channel on XRPL EVM testnet: check the contracts, read the channel, decide after the grade.
// Reads only. Offline it runs on the recorded logs; LIVE=1 also checks the contracts at the testnet's public node.
//   node examples/54-voucher-after-the-grade.mjs
import { readFileSync } from 'node:fs';
import { verifyVoucherNetwork, voucherSettlement, voucherStep } from '@moonbeam-foundation/sdk/x402';

const net = JSON.parse(readFileSync(new URL('../test/fixtures/x402/voucher-settlement.json', import.meta.url), 'utf8'))['xrpl-paid'];
if (process.env.LIVE === '1') {
  const rpc = async (method, params) => (await (await fetch('https://rpc.testnet.xrplevm.org', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json()).result;
  console.log('contracts:', await verifyVoucherNetwork(rpc, net));
}
const s = voucherSettlement({ chainId: net.chainId, finalizedBlock: net.finalizedBlock, logs: net.logs }, net);
console.log('channel:', s.channel, '· payment:', s.payment, '· settlement recorded:', s.settlementRecorded);
const at = { amount: s.charged, cap: s.cap, redeemed: 0n, validBefore: s.validBefore, now: s.validAfter + 60 };
for (const grade of ['complete', 'reject', 'pending']) console.log(grade, '→', voucherStep({ ...at, grade }));
