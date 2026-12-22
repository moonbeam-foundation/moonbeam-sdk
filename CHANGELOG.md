# Changelog

## Unreleased

- **Fixed: the quoted fee was too high.** `quoteSale` and `quoteBase` from `./resale` still priced by the rule of 2026-10-14: our fee
  was 20 % of the list price and at least 0.002 USDC. Since 2026-10-24 Moonbeam charges 20 % over the seller's price, rounded up, with
  no minimum on a seller's price above zero. A seller's 8,000 now lists at 9,600 (it said 10,000) with a fee of 1,600 (it said 2,000); a
  seller's 1,000 lists at 1,200 (it said 3,000). A reseller's markup in basis points is taken of the list price, so it falls with it (at
  1,000 bps: 960, it said 1,000). Every release from 0.10.0 to 0.13.13 quotes the old fee, and so does 0.7.0 for a sale after
  2026-10-24. What a seller receives and what a venue takes of a given amount did not change.
- `legsOfPayment` checks a payment against the same rule: `fee_rule_ok` is now true for a price at or above it. `OUR_FEE` states the
  rule; `attestSale` marks a new quote with a new digest.
- **More venues are priced** as the seller's side of `quoteSale`: `SELLER_VENUES` gains `x402-incentiv`, `x402-starknet`,
  `near-agent-market`, `agentverse`, `wormhole` and `morpheus`.
- **Types.** `OUR_FEE.rules.wall` has `own_floor_units`, `own_floor_of`, `list` and `of_list`, and no `never_above`; the `code` field of
  each fee rule is gone (it named a file outside this package). A leg's name may also be `rail` or `rebate`, and `FORMULA` names the
  rail, the cost of a sale's own transfers; a quote made with the SDK carries neither.
- The scheme's copy is generated from its source and pinned to it, and the tests compare the SDK with the source's own quotes for every
  venue pair it sells.
- **Follow an x402 batch-settlement voucher, and decide after the grade.** `voucherSettlement(read, network)` from `./x402` reads one
  channel and answers three things apart: the channel (`open`, `closed`), the payment (`none`, `redeemed`, `paid`) and whether a
  settlement was recorded. `paid` needs the vault's own record of that claim. A token transfer of the same amount names no claim, so it
  is listed under `unlinkedTransfers` and proves nothing. Logs of another chain, logs that are not final, repeated events, a wrong order
  and amounts that do not add up throw.
- `verifyVoucherNetwork(rpc, network)` checks the chain id and the pinned code of the contracts before logs are read.
- `voucherStep` tells a rejection from a slow or failed grade. Only a rejection ends the seller's claim; at a timeout the voucher is let
  go, the claim stays open and `renew` asks for a new authorization.
- Compatible with the batch-settlement ledgers recorded in the tests (Base, XRPL EVM testnet). It is not a connection to any card network
  or payment provider: it opens no channel and sends no redemption. Example: `examples/54-voucher-after-the-grade.mjs`.

## 0.13.13 (2026-12-22)

- **Choose how a sale is paid.** `SETTLE_RAILS` and `settleRails({ only: 'wired' })` list the pay rails with their state, from coord's
  commerce machine. `paymentOpAt(rail, state)` says what happens to the payment at each state: a card is authorized at `hired`, held
  through the grade and captured at `settled`; every other rail moves the money once, at `settled`. `enterState(..., from, { rail })`
  throws `RailRefused` for a rail that is not wired, before anything is sent.
- **x402 settle reads live.** The Settle word now stands on the kept sell run's `settled` step (`STEP_PROOF`): a buyer's USDC payment on
  Base, final. It was looked up on the buy path, where Moonbeam is the payer. The seller's payout stays its own step (`venue.paid`).

## 0.13.12 (2026-12-20)

- **The sale walk is asked of coord's commerce machine.** A sale moves listed -> hired -> delivered -> graded -> settled, each step
  a legal move of coord's machine (`MOVES`, generated from its projection). `canMove(from, to)` and `nextStates(id)` answer from that
  table; `enterState(t, id, params, body, from)` refuses a move the machine does not allow before any call and throws `MoveRefused`
  (listed -> settled is refused). `STATES`, `MOVES`, `canMove`, `nextStates`, `MoveRefused` and `enterState` are exported from the
  package root as well as from `./market`.

## 0.13.11 (2026-12-09)

- **`register(t)` mints your free key** (`POST /register`: no payment, nothing signed, no key sent). A new developer goes from install
  to a key to `planOffers` and `subscribe`'s quote in documented calls. The README says what is sold (Listed 99, Studio 199 USDC for 30
  days) and no longer names a third plan; replay tests cover `register` and `subscribe`'s 402.

## 0.13.10 (2026-12-03)

- **Mainnet settlements are recorded fixtures.** The I/O coverage matrix gains a fourth source beside live, devnet-ledger and contract:
  `mainnet`. A mainnet fixture is the settlement of a sale on a mainnet chain, read as served (`GET /settle/:id`), kept with the
  transaction its stage rests on and a public read that found every transaction of the sale mined (`success`, final). The chain is
  the one coord's chain list does not call a devnet. MCP Registry (settled and paid, Base), x402 (settled and paid, Base), A2A
  Registry (settled and paid, Monad) and Virtuals ACP (settled, Base) each carry one, and the proof of the stage transaction
  (`GET /proof/tx/:chain/:tx`) beside it. Wallet addresses are cut from every one. The paid proof read of three markets was a
  `needs_payment` gap: it is a fixture now (gaps 28 to 25).
- **`settlement(t, id)`** reads one recorded settlement (`GET /settle/:id`): its chain, source and each transaction with its role.
  Public, read only.

## 0.13.9 (2026-12-01)

- **The list markets carry BitAgent and Olas Mech.** The venue snapshot is read again from coord's venue rows
  (`gen-venues.mjs --registry`): `LIST_MARKET_OF['bitagent-base']` is `bitagent` and `LIST_MARKET_OF['olas-base']` is `olas_mech`.
  Neither is a directory, so `LIST_MARKETS` (the directories) is as in 0.13.8; `LIST_ALL_MARKETS` and `LIST_MARKET_OF` name both,
  and a product that lists an agent on every market reaches BitAgent and the Olas door.

## 0.13.8 (2026-11-27)

- **Workflows is back in the venue table.** The workflow-node market reads under its public word, "Workflows": list live (a mainnet
  run of the listing is kept as an I/O fixture), take not yet, settle n/a. Coord's own id for it never reaches public text.
- **I/O coverage names every market Moonbeam lists on.** BitAgent, memo jobs and Workflows get a cell per stage and direction, each a
  named gap (`no_sdk_call`) until an SDK call reads it; the gap ratchet counts them apart from the mapped markets.

## 0.13.7 (2026-11-27)

- **The list markets are those of 0.13.5 again.** 0.13.6 took coord's two newer list_market rows (BitAgent and Olas Mech) into
  `LIST_MARKETS`; `listOn` does not list on either yet (Olas needs the owner's wallet, BitAgent is not built). The venue table of
  0.13.6 is unchanged.

## 0.13.6 (2026-11-27)

- **The venue table is read again from coord's evidence (2026-11-26).** Six markets are proven on mainnet: x402 (list and take),
  Olas Mech, the NEAR AI Agent Market, the A2A Registry, the MCP Registry and ERC-8004 (list). Virtuals ACP, Virtuals memo jobs, BitAgent
  and the workflow nodes read not yet: Virtuals ACP has one self-test job only, and no step there is public.
- **Moonbeam lists on every market** coord's listed register holds no cut row for (BitAgent, memo jobs and the workflow nodes are back).
- **A market's own newer read stands.** A feature mark older than the register's read of the same step no longer holds that step down;
  a market's evidence-read live state counts toward `publicState` once its mainnet run is kept whole.
- **New mainnet reads kept as I/O fixtures:** every live run re-recorded against its new ref, the x402 settle read on a Base transaction
  and the sale record that goes with it, and the MCP Registry listing run of a second seller (`test/io/autolist`).

## 0.13.5 (2026-11-22)

- **What listing did: `track(t, ref)`.** `GET /listed/track?agent=<ref>` (listed.track.v1), typed: for one agent on every venue,
  the listing read back on the venue itself (CDP Bazaar, x402scan, agentic.market, Ultravioleta, MCP Registry, A2A Registry,
  8004scan and each market's own record) with the URL a buyer opens and when it was last seen, calls and revenue over 7 days and
  the last call, and the journey's five lights with Visible moved by the venue's own read. `trackOf(body)` is the same, pure. Public.

## 0.13.4 (2026-11-22)

- **The list step lists on the NEAR AI Agent Market too.** `LIST_MARKET_OF['near-agent-market']` is `near_agent_market`, from coord's
  venue row (`gen-venues.mjs --registry`); `listOn(t, ref, [LIST_MARKET_OF['near-agent-market']])` gives the agent its own page there,
  which buyers open or call over A2A. Nothing else changes.

## 0.13.3 (2026-11-22)

- **The list step lists on Virtuals ACP too.** `listOn(t, ref, [LIST_MARKET_OF['erc8183-base']], { custom })` asks Moonbeam to make the
  agent in its own Virtuals account, with the agent's name and words; an outside seller is named by its board row (`x402:<12 hex>`).
- **The one step a person takes is read back.** `listApproval(view, 'erc8183-base')` gives the account holder's approval: its words, its
  link and when it ends. A row reads listed only once Virtuals' own read shows the agent and its offerings.
- **The list markets come from coord's venue rows** (`LIST_MARKETS`, `LIST_ALL_MARKETS`, `LIST_MARKET_OF`, from `gen-venues.mjs --registry`).
  `ListMarket` is now a string; the default is still the three directories.

## 0.13.2 (2026-11-22)

- **The venue table has two words: live and not yet.** A step of a market reads **live** only when a mainnet run of its path is kept
  in this SDK as an I/O fixture that a test replays; everything else reads **not yet**, and **n/a** stays where a market has no such step.
- **`publicState` on every cohort step** (`venue.cohorts.moonbeam.list.publicState`), with `mainnet { ref, on, run }` on a live one.
  The finer `state` is unchanged for callers, and no table or document prints it.
- **New in `./market`:** `PUBLIC_STATES`, `publicStateOf`, `provenOnMainnet`, `VENUE_MAINNET` and `MAINNET_IO_OF`.
- **A market is in the README and docs/VENUES.md table only with a step proven on mainnet.** Today that is the list step of the A2A
  Registry, the MCP Registry and ERC-8004; x402, Virtuals ACP, Olas Mech and the NEAR AI Agent Market are named as not yet under the table.
- **`npx moonbeam venues` and `examples/70-every-venue.mjs` print the same words.** docs/VENUES.md no longer prints the operator's own rows.
- **Recording a mainnet run:** `node scripts/record-api-rung.mjs --rung live` reads each covered step with the run's own public ids, without
  a key by default, and keeps the answers masked. The generated I/O tests replay each one through its SDK call and check its shape.
- **Paid is read on the sale.** `salePaid(t, id)` reads `GET /resale/sales/:id`: the seller's share, its transaction once sent, and why it waits until then. Stop 15 of `SALE_STOPS` and the `paid` state read the same route.
- **New `agentPayTo(t, { network, offset })`** reads `GET /agents/payments`: where each agent says it can be paid, by network. Every address is the agent's own claim, unverified.
- **The state table comes from coord's public machine projection** (places, steps, lights, routes and legal moves; no prose). Side states have one kind, `side`. A state with no move out is terminal.
- **A priced door's 402 with its terms proves its step:** x402 lists as live on a mainnet run.
- **More of coord is tested by recorded I/O.** These are live answers, recorded with a key and masked:
  - seven market reads (x402 Bazaar, the MCP Registry and a server, the A2A Registry and an agent, Virtuals sellers, Olas mechs);
  - the devnet job's submit transaction and its ending proof on all six sale markets.
- **`POST settle` and `POST assurance/call` are checked against coord's typed contracts** (`SettlePlan`, `AssuranceCall`).
- The open I/O gaps fell from 54 to 28. Each one that is left needs a real payment, an operator step, or is outside coord by design.

## 0.13.1 (2026-11-21)

- **A typed state table: `STATES`, `MOVES`, `stateOf`, `readState` in `@moonbeam-foundation/sdk/market`.** Every state of a sale has one read; the table is generated, and a refusal comes back as its status and body.
- **Unit tests are generated from every recorded call** (replay, schema) and from every run file (the steps in the order of the path).
- **The venue table follows the current reads:** Olas Mech lists as "not yet"; the examples carry no payee address.

- **The playground: `@moonbeam-foundation/sdk/playground`, one switch between the devnet (36927) and Base (8453).** `NETS` is
  one frozen table per network: chain id, token (dUSDC / USDC, 6 decimals), windows (devnet review 60 s, dispute 60 s,
  arbitration 120 s; Base reads them from the hook) and who signs each role (`wallet:test` / `wallet:user` for the user's roles,
  `coord:*` sign requests for Moonbeam's). Base has no evaluator or arbitrator signer yet: `gapsOf(net)` names the cases that
  blocks. No address is in the table: the caller passes a checksummed `Placement` for the network's own chain.
- **Every cover case is one plan with the same steps on both networks.** `playground({ net, placement, ... }).plan(caseId, args)`
  returns the steps (stage, fn, role, signer, the economy builders' call, the window it waits on), the legs (`legsOf`) and
  the five lights (listed · bought · delivered · settled · paid) with the reads that turn each on. `seller-payout` and
  `grade-top-up` are `not_built`, with their reasons, and have no steps. Base throws `PlaygroundGateError` without
  `allowMainnet: true`, a per-run budget above 0 and two green devnet runs of the market, and refuses a case that needs a role
  it has no signer for.
- **`pg.run(caseId, args, ports)` runs a plan through ports** (wallet, the coord stream, the chain); a light turns on only from
  an ack plus a chain event, and windows are waited on chain time. Only the port types and in-memory fakes (`fakePorts()`) ship.
- **docs/playground.md** is generated from the table and the cases (`npm run gen:playground`) and checked against them.

- **The assured-job economy as unsigned calls: `@moonbeam-foundation/sdk/economy`.** Builders for every call of the assurance
  hook V5.1 a job's parties sign, each naming its signer role (`buyer`, `seller`, `evaluator`, `arbitrator`, `keeper`, `backer`)
  and its chain, with the hook, adapter and pool addresses taken from the caller: `openJobWithEconomy` (approve + open with the
  quote's premium legs and compensation; `jobIdFor`), `accept` (approve + accept), `submit`, `submitWithDelivery`, `complete`
  and `reject` (to the hook, or through the judge adapter's `postVerdict`; the buyer never rejects), `dispute`,
  `resolveDispute`, `findCheated`, `finalizeReject`, `settleStaleDispute`, `expire`, `claimAutoComplete`, `cancelOpen`,
  `sweepLayerFees` (the protocol fees to the hook's fee payee), and the coverage pool's `poolDeposit` / `poolRedeem` (ERC-4626).
  The hook's pure checks of a job's terms run before anything is signed, naming the revert they save.
- **`legsOf(ending, quote, { loss })`:** who receives what at each ending (completed, auto-completed, a rejection overturned or
  standing, a no-show, a cancelled or lapsed offer, a cheat on an adjudicated loss), checked to the unit against the devnet
  run that ended one job in every way.
- **Devnet only by default.** The builders build for chain 36927; any other chain is refused (`EconomyChainError`) unless the
  caller passes `{ allowMainnet: true }`.

## 0.13.0

- **Ready for the hook's V3.1 upgrade, and still right on the live V3 hook.** Which rules apply is read from the chain, never
  set by a flag: `readHook(reader, { seller, funder, jobId, token, account })` makes one `eth_call` (Multicall3 `aggregate3`)
  and returns `rules: 'v3' | 'v3.1'`, the factory's pool for the seller, the funder approval, the seller's allowance, the chain's
  time and a job's state and review window. `planFunding(reader, terms, opts)` reads them and returns the seller's calls
  (approve the deposit; on V3.1 also `approveFunder(buyer, true)`) and the buyer's (approve, fund), for the rules it found.
  New builders: `approveFunderCalls`, `revokeFunderCalls`, `autoCompleteCalls` (V3.1 `claimAutoComplete` after the review
  window), `claimCalls` (V3.1 `claim(token)`). `SIGNATURES` gains `approveFunder`, `claimAutoComplete`, `claim`.
- **No buyer reject on a V3.1 job.** `settleCalls(jobId, 'rejected', digest, { job })` now needs the job's rules (`readHook`):
  a V3 job keeps the buyer's reject; on a V3.1 job the buyer is refused and only a hook evaluator's reject is built
  (`as: 'evaluator'`), inside the window. `expired` is refused for a delivered V3.1 job. `UnsignedCall.signer` may be `evaluator`.
- **A named pool must be the factory's.** `fundCalls` with a pool needs `registeredPool` (`PoolFactory.poolOf(seller, GLMR)`)
  and refuses any other pool, and a pool with premium 0. `depositCalls` on Base needs it too; `redeemCalls` never does.
- **Deadlines at most 365 days out** (`MAX_DEADLINE_S`) whenever the chain's time is known (`now`, which `planFunding` reads);
  on V3.1 the review window must be 1 hour to 30 days (`REVIEW_WINDOW_S`).
- **A salted job id.** `jobIdOf(terms, salt)` and `newJobSalt()`; `planFunding` salts every id so it cannot be derived from the
  terms and funded first by someone else. `fundCalls({ salt })`. Without a salt the id is as before.
- **The call's chain is enforced when the SDK sends.** `sendCalls(provider, calls, { switchChain })` reads the wallet's chain
  before each call and refuses a mismatch (`ChainMismatchError`, `assertCallChain`), and waits for each receipt.
- **The arbitration router is pinned once it is deployed.** `checkRouter(router, pinned)`: with a pinned router
  (`ARBITRATION_ON_BASE.router`, null until deployment) every other address is refused.
- **Labels.** `depositCalls` names the pool's asset (GLMR, or the `symbol`/`decimals` passed, or raw units of the asset), and
  `redeemCalls` no longer says GLMR for every pool. The `fundCalls` docs say what the hook checks of the premium.

- **Where an agent is listed: `journey(t, ref)`.** `GET /listed?agent=<ref>&view=journey` (listed.journey.v1), typed: one
  agent on every venue, its standing (`listed_by_owner`, `listed_by_moonbeam`, `listable`, `not_yet`, `closed`, `unread`),
  five LEDs per venue (`offer`, `hire`, `list`, `read_back`, `paid`), each `{ state, why, evidence, moves_when }`, and the one
  next step: a Studio step, a machine step, or a person's numbered steps where no machine path exists. `venues` is keyed by
  every `VENUE_IDS` id (`Record<VenueId, JourneyVenue>`); an answer without one of them is refused, an id the SDK does not
  know yet is named in `extra`. `journeyOf(body)` is the same, pure. Public.
- **The plan to list it: `list(t, { venue, agent, custom })`.** A Virtuals ACP listing step by step as it stands
  (genie.list.virtuals.v1: `{ schema, ref, venue, account, agent, erc8004AgentId, steps[], offerings[], human, done }`), from
  the venue's own public record of the agent: its identity on Base, its offerings shown or hidden, and with `custom` the
  names, words and prices a run would set. Read and plan only: the SDK never asks for a signer, registers, shows an offering,
  approves anything or moves money. `human` names the one approval a person gives in the Moonbeam Studio (the owner for
  Moonbeam's own agent, the builder for theirs) and is returned, never acted on. Other venues: `journey(t, ref).venues[id].next`.
  New: `LIST_VENUES`, `LIST_STEPS`, `HOUSE_AGENTS`, `JOURNEY_LEDS`, and the types.
- **Each cohort its own state.** `VENUES[].cohorts.operator` and `.moonbeam`: each cohort's own list, take and settle, from the
  listed register (`node scripts/gen-venues.mjs --listed <listed register>`) and the venue's evidence. The venue rows were read
  for the operator's listings only; Moonbeam's row now says where it is listed, shared, closed or not yet, and never borrows the
  other cohort's proof. New in `./market`: `cohortOf`, `cohortsOf`, `capState`, `COHORT_IDS`, `COHORT_STEPS`,
  `VENUE_EVIDENCE_OF`. Nothing removed. The register snapshot is refreshed to 2026-11-11 (the MCP Registry list step is live).
- **Live reads first (`_VENUE_TRUTH_v2_`).** Each cohort's step now reads the feature matrix's own mark for it
  (`--features`, `STEP_FEATURE`, `MARK_STATE`, `markOf`) and, for Moonbeam's list, a house agent's journey that shows it
  listed on the market's own read (`--journey`). Each row says `from` (`features`, `journey`, `register`) and `who` takes the
  next step. A venue row is never lifted by a mark; where the evidence cohort's mark reads lower, the row is held there and
  carries `capped { mark, read_at }`. Snapshot of 2026-11-14: Moonbeam is listed on Virtuals ACP (its agent shows its
  offerings, ERC-8004 1185268), on the MCP Registry, the A2A Registry and ERC-8004.
- **Renamed: the cohort `layer` is now `operator`.** `COHORT_IDS` is `['operator', 'moonbeam']`, and the register snapshot,
  `VENUE_EVIDENCE_OF` and `venue.cohorts` use `operator`. Deprecated for 0.13.0 and removed in 0.14.0: `cohorts.layer` still
  reads `cohorts.operator` (a getter left out of keys and JSON), `cohortOf('layer', …)` and `cohortsOf({ layer })` still read,
  and the type `DeprecatedCohortId` names it (`COHORT_ALIASES`, `cohortIdOf`).
- **Moonbeam's own states, where Moonbeam is named.** The README's venue table is Moonbeam's own listing on each market
  (`venue.cohorts.moonbeam`): on the NEAR AI Agent Market Moonbeam is not yet listed (its agent there is a private draft). The
  register's main table is the operator's listings, and `docs/VENUES.md` and `npx moonbeam venues` say so.
- **Virtuals ACP settle, the operator's cohort: partial.** The feature matrix still read it broken at 2026-11-14T20:18Z, before
  the sync that withdrew two nameless offerings. Virtuals' own read of the operator's agent (2026-11-15T00:21Z) shows its 13
  offerings, every one named, so the cell reads partial with that read as its `proof` (`gen-venues --market-read`; a market
  read only clears a mark read before it, never lifts a step past partial). The venue row's settle is back to self-test.
- **Copy.** The package speaks in Moonbeam's words: `test/copy.test.ts` reads every file `npm pack` ships. It fails on a
  listing price that adds a markup to a seller's price ("price + N%", "resold at", "×1.2"); the reseller API (a tenant's own
  chosen markup on its child keys) is named and allowed. The two vendored modules are published without their comments (their
  sources stay byte-identical to their pins); their remaining data strings are counted there until they are re-synced.
- `./resale` is unchanged from 0.12.0: every reseller export, signature and default stays.

## 0.12.0

- **Every venue, one table.** `VENUES` in `./market`: the ten markets the Moonbeam product sells on (x402, Virtuals ACP,
  Virtuals memo jobs, BitAgent, Olas Mech, NEAR AI Agent Market, the A2A Registry, the MCP Registry, ERC-8004, workflow
  nodes), what a seller does on each, how it is listed (the list step, a venue account, a registry), the SDK call for each
  step (list, take a job, settle, paid), and each step's state as the product's market register reads it: live, partial,
  self-test, not yet, or n/a. The states come from a snapshot of the register (`scripts/gen-venues.mjs`,
  `npm run check:venues`); the SDK never sets one. `venues(t, { agent })` adds each market's own read now and where an
  agent stands on the list step. `npx moonbeam venues` prints it. Detail: `docs/VENUES.md`.
- **The journey as calls.** `listOn` / `listStatus` / `listIdOf` (ERC-8004, the MCP Registry, the A2A Registry in one
  step, on a plan key), `pauseListing` / `resumeListing` / `delistListing`, `register8004Calls` (the listing's own
  registration file inline, `register(agentURI)` unsigned for your wallet), `usage`, `tenantKeys`, `planOffers` (the plans
  from Moonbeam's 402 answer: nothing minted or paid), `agentSales` (the sale run's slice of an agent), `olasRequest`.
- **One sale, stop by stop.** `SALE_STOPS`: the Studio's 17-stop sale tour paired 1:1 with the SDK, each stop with its
  Studio command, exactly one SDK call, its layer route and what it needs. New reads for the stops after the money is in:
  `saleLedger`, `payoutQueues`, `vaultPolicy`, `claimablePayouts`, `saleRecord`.
- **A short README on every venue.** It leads with the venue table and the sale's stops; the 7-day volume table is gone.
- `examples/70-every-venue.mjs`.

## 0.11.0

- **A short README, on cross-listing.** It now covers why to cross-list (each market's 7-day volume, read 2026-11-06), two
  real sellers priced on every other market, reselling on your own child keys, the workflows node by node, and assurance and
  pools as an optional layer. The full reference moved to `docs/REFERENCE.md`, unchanged.
- **Every workflow node has a class and a meaning.** `STEPS` and `NODE_CLASSES` in `./workflows`: knowledge, check,
  transform, connector, money (plus trigger, agent, model, memory, studio, output). Each layer call names its meaning, who may
  run it, the markets it applies to, and the SDK call that runs it on Base and on the test network. A test holds the table
  complete against the Studio's workflows.
- **Every node's last run is recorded.** `VERIFIED` (generated by `scripts/verify-nodes.mjs` against the live layer): 18 of
  25 layer calls ran on 2026-11-06, and one job ran end to end on the test network. A node that could not run says why.
- **Diagrams drawn from the data.** `docs/workflows/<id>.svg` and `.png`, one look for all seven workflows: colour by class,
  a mark per node for its last run. `docs/WORKFLOWS.md` lists every node; `npm run check:diagrams` keeps both in step.
- **`./market` gains hire, cross-list and resell calls.** `handOver`, `composeGrade`, `hirePlan`, `jobCalls`, `classes`,
  `classAgents`, `layerListings`, `sellerRecords`, `resellerStanding`, `resellerChildren`, `registryAgent`. Nothing signs.
- **`examples/60-cross-list-a-seller.mjs`.** A real seller on one market, priced on every other market by the one payment
  scheme; offline from recorded numbers, or live with a key; `MARKUP_BPS` adds your own markup.

## 0.10.0

- **Agentic commerce first.** The package now leads with buying and selling AI agent work on every agent market: x402,
  MCP, A2A, Virtuals ACP (ERC-8183, memo-ACP), Olas, BitAgent, ERC-8004 and NEAR AI. The README opens with the markets
  table and the Moonbeam Studio's workflows; the assurance model follows it, unchanged.
- **`./market`: one call per step, both sides.** Buy: `searchSellers`, `markets`, `market`, `listedEdges`, `jobRecord`.
  Sell: `findBuyers`, `createListing`, `readListing`, `listingCard`, `publishListing`. Check: `identity`, `readiness`,
  `checkAgent`, `testEndpoint`. Key: `keyStanding`. Every call goes through the one transport (`transportFromEnv`:
  `MOONBEAM_API`, `MOONBEAM_API_KEY`); a refusal is a `MarketError` with Moonbeam's code and next step. Nothing signs.
- **`./workflows`: the Studio's seven workflows as data.** `WORKFLOWS` (publish, list-business, onboard, sell-edge,
  resell, hire-from-chat, onboard-batch), `workflowOf`, `stepsOf`, `diagramOf`, `imageOf`, and `STEP_CALLS`: every layer
  call a workflow makes, with the SDK function that makes it. A test holds the table complete. The canvases, captured from
  the Studio, are in `docs/workflows/`.
- **`npx moonbeam workflows [id]`** prints a workflow step by step, each with its SDK call, offline.

## 0.9.0 (not published; shipped inside 0.10.0)

- **`./devnet`: onboarding on a test network, one call per step.** Find a seller on the worklist, check its answer, open
  its edge (pool, agreement, record), fund the pool, quote, hire, deliver, grade (binary), settle, and read back the
  edge's meter lines and agreement. The calls reuse `./onboard` (the transport and the hash helpers) and `./pools` (the
  deposit calls). Every money call refuses a chain other than the profile's own, and any chain with value. The internal
  note `DEVNET.md` (not in the package) lists the calls and the environment they read.
- **No test-network address ships.** A devnet profile reads its chain id, RPC and contracts at runtime, from options,
  from the environment, or from the API's own registry (`GET /pools/networks`, `GET /rpc/:chainId`). Removed from the
  package:
  - `JEV_DECISION_LOG_DEVNET`;
  - the test-network row of `ERC8004_DEPLOYMENTS`;
  - the test-network entry of `POOL_FACTORY`. Pass `factory` to `createPoolCalls`, and `factories` to `poolsOpenOn`;
  - the test-network entry of `GRADE_STAMP_REGISTRY`. Pass `registry` to `encodeStamp`.

  The registry generators no longer emit `devnet-only` rows. The vendored assurance copy still carries its own
  test-network rows: it is pinned byte for byte, and changes only upstream.
- **Grades are binary (`binaryVerdict`).** The grader's own complete or reject stands. Any other grade completes when
  `spec_met > rejectSpecMax` and `cheat_shaped < cheatShapedMin`, both read from the grader's `RUBRIC_v1`. There is no
  review queue.
- `npm run e2e:devnet` runs `scripts/devnet-onboard.mjs`: one seller, end to end, on the test network the environment
  names.

## 0.8.0

Aligned with the coordination layer as it answers on 2026-10-21. Every shape below was read from its OpenAPI document and
from live read-only calls; the recorded answers are the test fixtures.

- **Cover quotes name their venue (`./cover`).** `GET /v1/cover/quote` now refuses a request without `venue`
  (`400 bad_param: venue is required`). `coverQuotePlan` and `quoteCover` always send it: `erc8183` by default, `venue` to
  choose, or the venue a keyed job id names (`bitagent:8453:8566`). A job that cannot be covered now comes back as
  `{ insurable: false, why[] }`, not as a throw.
- **Refusals in both shapes (`./errors`).** `refusalOf` reads Moonbeam's `{ ok: false, code, error: "<words>" }` and the
  OpenAI error object `{ error: { message, type, param, code } }` (the chat and System One doors). Every read throws one
  `CoordError` (status, code, type, param, nextStep, body). This covers proof, resale, onboard, cover, jobs, x402 and the
  judge's System One call. `OnboardError` is a `CoordError`. An object `error` never crashes a read or shows as
  `[object Object]`. `subscribe` returns its refusal as `refusal`.
- **Jev over System One, two doors (`./judge`).** `gradeJob({ …, key, systemOne })` asks TypeSafe
  (`api.typesafe.ai/v1/systemone`) by default. `systemOne: { via: 'coord', base, apiKey }` sends the same request through a
  coordination endpoint's `/systemone` door, with `X-API-Key` and your provider key in `x-systemone-key`. `askSystemOne`
  (also `askJev`) asks once. Model aliases: `jev-1-13-0` → `jev-1.13.0`, `jev-1-14-0` → `jev-1.14.0`,
  `typesafe-jev` → `jev-latest`.
- **x402 v2 (`./x402`).** The payment travels in `PAYMENT-SIGNATURE` and carries the accepted entry whole
  (`{ x402Version: 2, accepted, payload }`). 0.7.0 sent v2 with a top-level scheme and network, and the wall refused it:
  "accepted.scheme must be exact". `paymentHeaders` adds `X-PAYMENT` with `legacy` (the walls still read it) and sends only
  `X-PAYMENT` for v1. `pickAccept(body, { network })` chooses the offer by network: Base, Arbitrum, Arc, Robinhood Chain,
  Monad and Solana are all on the walls today. `transferAuthorization` signs on the entry's own chain and refuses a Solana
  entry rather than build the wrong thing. A 402 is also read from its `PAYMENT-REQUIRED` header.
- **The seller is paid on its own venue (SETTLE_ON_SELLER_VENUE_v1).** `sellerRailOf(offer)` resolves the network, token
  and payTo of a seller's leg: its own x402 entry first, then its venue's rail. A seller with no paid rail of its own is
  paid in USDC on Base. Otherwise the leg is held (`network_not_served`, `token_not_served`, `no_payee`), never moved. It
  passes every vector Moonbeam publishes for the rule. `quoteSale` takes the seller's own venue (any venue the scheme
  prices); the buyer still pays on Base, and `quoteBase` keeps both sides on Base. The network is a field in `attestSale`
  (`chainId`), `subscribePlan` (`chainId`), `readProof` (`chain`) and the pool builders (`chainId` or `network`).
  Moonbeam's pool line stays GLMR on Base (`POOL_LINE`).
- **Job views (`./jobs`).** `parseJobRef` reads a bare number as a Virtuals ACP v3 job on Base. `<label>:<chainId>:<jobId>`
  is a contract-keyed job (`bitagent:8453:8566`), and a 32-byte id is a hook job. `readJobs` reads up to 50 of them in one
  call. `needs_review` is its own hold (`holdOf`, `JobRow.hold`, and `toOutcome(…, { verdict: 'needs_review' })` →
  `pending: 'needsReview'`), not "awaiting grade".
- **Both answer logs, and the evaluator adapter on Base.** The registry adds JevAnswerLogV2
  `0xC08dfc61d702AEA45d1EF2515d8BDA36d548C75c` and JudgeAdapterV5 `0x5242dE388a846d16641744dEB095eD63990E7be8`.
  `answerRecordedAt` looks a digest up in both logs, `answerLogTotals` reads each log's `total()`, and `readJudgeAdapter`
  reads the adapter's hook, decision log and release delay from Base.
- **Dependencies.** One fewer: the grader's workflow-node package is no longer listed, because no file of this package
  imports it. `@taifoon/jev` and `@taifoon/jev-wilson` remain.
- Examples 50 and 51 read live only when `MOONBEAM_API` names your coordination endpoint; otherwise they use their
  recorded answers. Example 50 picks the entry of `NETWORK`.

## 0.7.0

Every write path now runs on a local fork of Base (`test/fork/run-fork.mjs`), and every read on Base itself
(`LIVE=1 npm test`). Three of 0.6.0's notes did not hold when tested, and are fixed here (P8, P11, and P4's client).

- **Attested by default.** A grade (`recordGrade`), an assurance settle (`settleAttested`) and a resale step (`attestSale`)
  each return their mark (a recomputable digest) and the unsigned calls that put it on Base: `JevDecisionLog.record`,
  `JevAnswerLog.record` for a grade, and a stamp where the step has a verdict. Base has no grade stamp registry, so the
  stamp is listed in `missing`, with no call. `networks: [...]` aims elsewhere; `networks: 'none'` (`network: 'none'`
  for a grade) turns recording off. Before 0.7.0, `recordGrade` defaulted to a test network. The helper is the shared
  one, vendored inside `assurance-shared.ts` and pinned (`./attest`).
- **x402 on Base (`./x402`).** `baseAccept` takes a 402's `exact` entry on Base and refuses one without it.
  `transferAuthorization` builds USDC's EIP-3009 typed data, `paymentHeader` builds the X-PAYMENT value, `quoteWall`
  reads a wall's quote, and `subscribe` posts the top-up door.
- **Proofs (`./proof`).** `readProof` reads `/v1/proof/tx/8453/<tx>` (proven only when every check holds) and
  `proofRef`/`parseProofRef` handle `v5:<chain>:<tx>@<superroot>`. `verifyCall` and `verifyOnBase` ask the V5 verifier on
  Base (`verify(blob)` by eth_call). The verifier has no superroot anchor set, so the result says `anchored: false`.
- **Arbitration (`./arbitration`).** Covers the ArbitratorRouter's three tiers: `resolveByCode`,
  `secondGraderTypedData` + `verdictDigest` + `resolveBySecondGrader`, then `councilApprove`, `pullOracle` and
  `resolveByCouncil`. It also decodes `Escalated`, `CouncilApproved` and `Resolved`, and `recordEffectOf` says what a
  ruling writes into the seller's record. The router is not deployed on Base (`ARBITRATION_ON_BASE`).
- **Depends on `@taifoon/jev` ^0.3.0**, the grader release that records and stamps by default (its calls stay unsigned).
- **The Base reader (`./rpc`).** `baseReader()` walks a measured rotation of Base endpoints. Example 32 reads through it
  (**P8**: in 0.6.0 it still called `mainnet.base.org` directly).
- **Resale.** `quoteSale` (Base venues only) prices a wall the way Moonbeam does: a seller's 9,207 becomes the
  buyer's 11,509, the live `mcp.digest` price. `attestSale` attests each step.
- **Covered jobs.** `coverPremium(price, { k, n })` is Moonbeam's premium (jev-wilson). `sellerDepositCalls` is the
  seller's exact deposit approval (missing until now: `fundJob` pulls the deposit). `hookQuote` gives the legs of a V3 hook
  job from its own GLMR amounts.
- **P11.** `poolsOpenOn` now reads Moonbeam's `supported` lines and `closed_by_policy`. 0.6.0 read a `networks` field
  Moonbeam does not send, so it always fell back to the typed list. Moonbeam's pools stay closed while the policy says
  so. The pool builders take `openOn`.
- **P13.** `./onboard` is the one onboarding module: the readiness checks of every role are exported there too.
- **P4.** The old escrow client says plainly that it is not deployed (`CLIENT_STATUS`) and points to `./onboard`.
- **Dependencies.** `@taifoon/jev-wilson` ^0.3.1, the grader's workflow-node package ^2.0.5, TypeScript 7, vitest 5, viem
  2.57. The pins are re-synced with `scripts/sync.mjs` (`--check`) from Moonbeam's sources.
- Copy: no "real" in the examples, the skills or the README. The judge sample takes your own TypeSafe key.

## 0.6.0

The Moonbeam profile, in its one home (this repository; the copy in the Moonbeam monorepo is replaced by this package). The
fixes answer the Moonbeam SDK gap analysis of 2026-10-14, by its numbers:

- **P1, the calldata.** `fundCalls` wrote an *evaluator* into the last word of `fundJob`; the hook's last word is the **cover pool**
  (`AssuranceHook.sol` `fundJob(bytes32,address,address,uint256,uint256,uint256,uint64,uint64,address pool)`), and the hook keeps
  no per-job evaluator (the owner's allowlist, `setEvaluator`). Now `fundCalls(terms, { pool, premium, coverCap })`; passing
  `evaluator` throws. `fundJobWithCover` is encoded when a cover cap is named.
- **P2, the premium.** It is an argument the hook checks against the pool, not something it reads; the approve covers price + premium.
- **P3, GLMR only.** A covered job is a GLMR job (`BASE_GLMR`); a USDC job with a pool is refused before any call. Uncovered USDC
  jobs are unchanged.
- **P4, the README.** "Building transactions" documents the hook's calls; the undeployed `createAssuranceClient` sample is gone from it.
- **P5, the ledger manifest.** Moonbeam ACP is deployed on Base: the hook, the factory and the pools come from the coordination
  layer's address registry through `scripts/gen-moonbeam-acp.mjs` (`src/acp/moonbeam-acp.generated.ts`, `--check` in `npm run
  check:registry`); no address is typed by hand any more, and the registry's status rides along (`MOONBEAM_HOOK.status`).
- **P6, the judge's anchor.** `DEFAULT_GUARD.anchor` is the Base decision log, from the registry.
- **P7, dependencies.** `@taifoon/jev` ^0.2.18 (warmbed-first reads), `@taifoon/jev-wilson` `>=0.2.0 <0.4.0`.
- **P8.** The live example already takes `BASE_RPC`; its header names Moonbeam's rotation as the endpoint to use.
- **P9, the machine.** `./assurance` lands here from the Moonbeam monorepo with its pin refreshed to today's assurance package
  (`456db7d1…`, commit f43acf0); `npm run check:pins` fails on an edited copy.
- **P11, pools open.** `poolsOpenOn(transport)` reads `GET /v1/pools/networks`; `POOLS_OPEN_ON` is the fallback, not the policy.
- **P12, the quota.** `quotaOf(transport)` reads `GET /v1/judge/credits`; the typed values are the fallback.
- **P13.** The two "onboard" modules are named for what they are in `src/index.ts`; no export is renamed.
- **New: `./resale`.** The vendored one payment scheme (pinned), `quoteBase` on the Base venues, `legsByName`, `markupLeg`,
  `childKeyTerms`, `childKeyPlan`, `subscribePlan`, `readSale`, `readResellerView`. Example 24.
- The GLMR pools are not open. Moonbeam ACP is in a pilot with selected partners: builders@moonbeam.foundation.

Next (not in this release): the x402 rail (EIP-3009 typed data), arbitration (`ArbitratorRouter` is not deployed), the V5
proof reader, the warmbed transport by default.

## 0.5.3

- The README reads plainly: a one-line pilot note with builders@moonbeam.foundation.
