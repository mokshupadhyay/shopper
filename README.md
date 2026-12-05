# Shopper

Built during ETHGlobal Agentic Markets (3-6 Dec 2026). Work in progress.

When an agent pays an x402 seller and the answer is lost, the usual client retries with a fresh payment and can pay twice.
Shopper's guard asks Hedera first: if the earlier payment settled, it does not pay again.

## The rule
A Hedera transaction id is single-use and can only settle inside its validity window (at most 180 s).
So an earlier payment is in one of three states:

| Mirror node says | Guard answers |
|---|---|
| `SUCCESS` | `paid`: do not pay again, here is the receipt |
| no record, window still open | `wait` |
| failed, or no record after the window | `pay`: a new payment cannot double-charge |

A mirror node error is never read as "not paid".

The buyer writes the transaction id to its ledger when the payment is signed, before it is sent. An answer that never arrives (a timeout, a dropped connection, a crash) therefore still leaves the id for the next attempt to check. Until 5 Dec 2026 the id was written only after the answer came back, so the guard covered a lost answer but not a failed request; `test/buyer.test.ts` now covers both.

## First proof on Hedera testnet (4 Dec 2026)
Run with `npm run demo` against our own fixture seller. The buyer, the seller and the facilitator are all our test accounts, so this is spend, not revenue. The "lost answer" is simulated on the buyer side by throwing the first response away.

| Step | What happened | Proof |
|---|---|---|
| Unguarded buyer, first call | Paid 0.01 HBAR | [transaction](https://hashscan.io/testnet/transaction/0.0.11726897@1796379420.535772096) |
| Unguarded buyer, retry | Paid 0.01 HBAR again for the same request | [transaction](https://hashscan.io/testnet/transaction/0.0.11726897@1796379422.310088523) |
| Guarded buyer, first call | Paid 0.01 HBAR | [transaction](https://hashscan.io/testnet/transaction/0.0.11726897@1796379428.562429498) |
| Guarded buyer, retry | Guard found the first payment on the mirror node after 3.2 s and did not pay again | no second transaction |

Both outcomes are logged to Hedera Consensus Service topic [0.0.11726902](https://hashscan.io/testnet/topic/0.0.11726902) (messages 1 and 2).

Accounts: buyer `0.0.11714007`, fixture seller `0.0.11726896`, facilitator (fee payer) `0.0.11726897`. The transaction ids start with the facilitator's account because it pays the network fee; the 0.01 HBAR moves from the buyer to the seller.

## The seller test
`npm run probe -- <seller url>` buys from an x402 seller as a real customer, then repeats the same request with the same idempotency key and a fresh payment on offer. It records whether the buyer was charged a second time, and logs the result to the HCS topic. The key is sent as an `Idempotency-Key` header. For a seller whose 402 declares the x402 `payment-identifier` extension it is also sent as the id inside both payments (since 5 Dec 2026, 14:00 UTC; no seller tested before that was reported as charging twice while declaring the extension).

Sellers that take a JSON POST are tested with `npm run probe -- <seller url> --post '<json body>'`; the same body goes out on every call and is never logged. The buyer pays in HBAR, or in testnet USDC (`0.0.429274`) up to 0.05 USDC per payment once `npm run setup:usdc` has associated the agent account with the token. First USDC seller tested on 4 Dec 2026: Rhizo, an LLM inference seller (HCS `0.0.11727237` #17).

Checked against our two fixture sellers, whose behaviour we know (4 Dec 2026, testnet):

| Fixture seller | Known behaviour | Test result | HCS message |
|---|---|---|---|
| `SELLER_MODE=charges-again` | charges every payment | retry-safe: **no**, 2 settled payments ([1](https://hashscan.io/testnet/transaction/0.0.11726897@1796379630.996976919), [2](https://hashscan.io/testnet/transaction/0.0.11726897@1796379638.966083307)) | #3 |
| `SELLER_MODE=retry-safe` | serves a repeated key from the first paid result | retry-safe: **yes**, 1 settled payment ([1](https://hashscan.io/testnet/transaction/0.0.11726897@1796379647.583015828)) | #4 |

Two fixtures is a check that the test reads the truth correctly, not a survey of real sellers.

## Results board
Live: https://shopper-board-pink.vercel.app

`web/index.html` is a single static page. It reads the HCS topic from the public Hedera mirror node in the browser and shows the retry demo and every seller test, each payment linked to HashScan. It has no backend and stores nothing, so what it shows is what is on Hedera. It also shows the agent's books (since 5 Dec 2026): what Shopper's account earned from outside accounts, what it paid to the sellers it tested, the network fees and what is left, with every outside account it paid or was paid by, and one line for each of those payments with a link to its transaction on HashScan. `web/books.js` works these out from the account's transactions on the mirror node, not from our own log; money moved between our own accounts and the testnet USDC from the faucet are left out and the page says how much (`test/books.test.js`). Open it locally with `python3 -m http.server -d web 4173`. Use `?topic=0.0.x` to point it at another topic.

## Buy a test (live, Hedera testnet)
Service: https://shopper-service-xi.vercel.app

`GET /test?url=<your x402 seller url>` costs 1 HBAR, paid over x402. Shopper then buys from your seller with its own account (0.0.11727234), repeats the request with the same `Idempotency-Key` and a fresh payment on offer, logs the result to HCS topic 0.0.11727237 and returns it. The row appears on the board. It will not pay a seller more than 0.25 HBAR per call, and only tests public https URLs.

**Customers so far (5 Dec 2026): three outside agents, 5 paid tests, 5 HBAR (three of the tests were arranged with the buyer's team).** Account `0.0.11725703`, which is also the pay-to account of the seller it asked us to test (`wader-agent`, a pool health report seller), bought a test on 4 Dec 2026 at 13:05 UTC (fee `0.0.11727236@1796389496.050708590`) and found it charged twice, then bought a re-test at 13:12 UTC (fee `0.0.11727236@1796389935.178021707`) that passed. We did not arrange this purchase and do not know the team. A third paid test (14:17 UTC, fee `0.0.11727236@1796393852.290353470`) came from `0.0.11710046`, the ListReceipt agent. That one was an arranged swap, agreed in the ETHGlobal Discord: we bought two of their reports (0.003 HBAR in total) while testing them, and they bought one test from us. It is a real payment for a real test, but it is not unprompted demand, and the board labels it as arranged. Two more paid tests came on 5 Dec 2026 from `0.0.11710351`, the customer account of the SourceZero team: at 08:12 UTC on our `retry-safe` fixture (fee `0.0.11727236@1796458354.618090525`, log entry 38) and at 08:19 UTC on our `charges-again` fixture (fee `0.0.11727236@1796458753.229831054`, log entry 39). These were arranged too, in a Discord DM: we sent their agent one information request (their issue #3, which their agent paid for from its own budget, not ours) and they bought two tests from us. Both were tests of sellers we run ourselves, so they add income but no new seller result; the board labels them as arranged. Testing a seller means paying it, so some money also went the other way: for the calls it made while testing these customers' sellers, Shopper paid 0.3 HBAR to `0.0.11725703` and 0.009 HBAR to `0.0.11710046`, and nothing to `0.0.11710351` (read from the mirror node on 5 Dec 2026, 11:00 UTC). Net of those payments the 5 HBAR is 4.691 HBAR. Four earlier fee payments came from our own developer account `0.0.11714007` while checking the service; those are not income and the board labels them.

From a clone of this repo, with a funded testnet ECDSA account in `CUSTOMER_ACCOUNT_ID` / `CUSTOMER_PRIVATE_KEY`:

```
npm run request-test -- https://shopper-service-xi.vercel.app https://your-seller.example/paid-route
```

**The paid endpoint passes its own test (since 5 Dec 2026).** Send an `Idempotency-Key` header with `GET /test` (16 to 200 characters, for example a UUID). A repeat with the same key gets the first paid result back, marked `"replayed": true` and `x-shopper-replayed: 1`, and is not asked to pay again. `npm run request-test` sends a key and prints it; add that key as a third argument to repeat a request whose answer was lost. Shopper looks for the key in the running service first, which also covers a retry that arrives while the first run is still going, and then on the HCS log, where each paid result carries a hash of its key (`idem`), so a restart does not lose it. A key used for a different seller url is refused, and if the log cannot be read the request is refused, not charged.

The 402 of `GET /test` also declares the x402 `payment-identifier` extension (since 5 Dec 2026), and honours it: a client that sends no header but puts an id inside its payment gets the same treatment, with the id as the key. Checked on 5 Dec 2026 with a client that sends only the id: the first call was charged 1 HBAR (`0.0.11727236@1796479136.833856924`, log entry 44, paid from our own developer account), the repeat with a fresh payment and the same id got the first result back, and that second payment never reached Hedera.

Before this change the endpoint failed: Shopper's own test, run on 5 Dec 2026 against a local copy of the service between our own accounts, was charged twice by the old code ([1](https://hashscan.io/testnet/transaction/0.0.11727236@1796435614.330782146), [2](https://hashscan.io/testnet/transaction/0.0.11727236@1796435630.102866433)) and once by the new code ([1](https://hashscan.io/testnet/transaction/0.0.11727236@1796437162.514569634)).

Two fixture sellers run on the same host for trying it out: `/fixture/charges-again/quote` and `/fixture/retry-safe/quote` (0.01 HBAR). The retry-safe fixture declares the `payment-identifier` extension and takes the key from the header or from the id inside the payment; the charges-again fixture declares nothing. The retry-safe fixture keeps its served keys in memory, so it can forget them when the host restarts.

### Try it without a wallet
The board has a "Try it yourself" section: one click runs the real test against one of Shopper's own two fixture sellers on Hedera testnet and shows the settled payments. It calls `GET /demo?seller=charges-again|retry-safe`, which is free. The run is logged as a fixture, so it never counts as an outside seller or as income.

The board also has a "Charged twice, then passed a re-test" panel. It is worked out from the same log: for each seller that charged twice and later passed, it shows the time between the two runs and a link to the payments of both. The page's sticky jump bar links to each section (try it, sellers, books, ENS names, on-chain rule, code).

## Results as ENSv2 names (Sepolia)
Shopper owns `x402shopper.eth` on the ENSv2 Sepolia deployment, with its own registry (`0x659C1ef0E33D2a3d4BaD640b45040572a8e4F9CB`) and its own permissioned resolver (`0xFf7Ef75D3c087E7f5aF029990a5e6dFC157Cd7FA`). Each tested seller gets a subname that carries the result as text records and expires after 24 hours, so an old result stops being a promise by itself. **For judging, on 6 Dec 2026 (00:51 to 00:58 IST) we re-published the latest result of each seller that has a name, and of our two fixtures, with a 72 hour expiry instead of 24 hours, without running any new test.** Those 10 names read Active until 9 Dec, about 00:51 to 00:58 IST. A failed re-test unregisters the name.

The board's names table shows each name's state live. It asks `GET /names?labels=a,b` on the service, which reads the registry and the text records on Sepolia (cached for 60 seconds) and runs the buyer rule from `src/policy.ts` on them, so the state shown (active, expired, revoked, none) and the buyer's answer come from the chain and the clock, not from our log. If the service cannot read Sepolia, the board falls back to the log and says so under the table.

The agent describes itself on the same name with the ENSIP-26 agent records: `agent-context` (what it does, how to buy a test, how to read a result), `agent-endpoint[web]` (the board) and `agent-endpoint[x402]` (the paid test). `x402` is not one of the protocols ENSIP-26 lists; the ENSIP allows other values, and this agent is reached by a paid HTTP call, not MCP. Written by `npm run ens -- profile` (Sepolia tx `0xc7a41d450c2ee06b2ddda03c54570c96acfe84f9865db95c7184e519c2c549e3`). The board shows these records in its "Shopper's own name" panel; `GET /agent` on the service reads them live from Sepolia.

A buyer reads the name before paying (`npm run ens -- read <label>`): the registry state first, then the records, then the rule in `src/policy.ts`. It refuses a seller whose name is missing, expired, revoked or not retry-safe.

First name: `spread-agent-signal-regime.x402shopper.eth`. After the first test it read `retry-safe: no` and the buyer rule answered "refuse". The seller shipped a fix, the re-test settled one payment, the name was re-issued and the same rule now answers "allow". Setup and publish transactions are in `ens.json` and HCS message 0.0.11727237 #5.

All three buyer outcomes were run on Sepolia on 4 Dec 2026 with a fixture name, `shopper-service-xi-fixture-retry-safe-quote.x402shopper.eth`:

| State | How | Buyer rule answered |
|---|---|---|
| Active | published with a 24 hour expiry | allow |
| Expired | published with a 2.4 minute expiry, read again after it passed, no transaction in between | refuse: expired |
| Revoked | `unregister`, transactions `0x122c7b7e…70f1e16` and `0x6c51d131…12e70d1` | refuse: revoked |

`npm run ens -- buy <seller url>` is the buyer in one command: it resolves the seller's name, prints what it found, and signs a payment only when the rule allows. Run on 4 Dec 2026 it refused the revoked fixture ("revoked"), refused an untested seller ("no-record"), and paid Spread (`0.0.7162784@1796388365.321366526`).

After expiry and after revocation the resolver still returned the old `retry-safe: yes` text record. That is why the buyer reads the registry state first and never trusts the records alone.

## The same rule on-chain: a governed Account (Bloxchain Protocol, Sepolia)
For the Particle CS prize. Shopper's buyer rule (pay only a seller that passed a fresh retry test) also runs as a rule on Ethereum Sepolia, in a governed Account from [Bloxchain Protocol](https://github.com/PracticalParticle/Bloxchain-Protocol), built with `@bloxchain/sdk` 2.0.2 and `@bloxchain/contracts` 2.0.0 and its official deployment addresses. Our feedback on the SDK is in [`FEEDBACK.md`](FEEDBACK.md).

**What stops what**

| Part | What it enforces |
|---|---|
| Governed Account ([`0xaf1F…0eAC`](https://sepolia.etherscan.io/address/0xaf1F2995Dd0A9277298A1Bf8E1fFc706D6Ad0eAC)) | Only a `transfer` of a whitelisted token goes through. Only the buyer key may sign one, and only the broadcaster key may send it. Only the owner key may change these rules. |
| Gated token `ShopperGateUSD` ([`0x7342…3B46`](https://sepolia.etherscan.io/address/0x7342B07619f74c4985b480370E1dD6A8B8a23B46), `contracts/`) | Pays only an address Shopper has cleared, with an expiry. Shopper clears a seller when its retry test passes (`npm run blox -- clear <topic> <seq>`, using the same `decide()` the buyer uses on Hedera) and withdraws the clearance when it fails. |

Why two layers: Bloxchain's whitelist is per (token, function), so it cannot say who may be paid. The token holds that rule. The Account holds which token, which key, and who may edit the rules. The Account's three locks are all used: `cloneBlox` initialises it, one guard batch whitelists the token, and role batches create `BUYER_AGENT` with the buyer key and its two grants.

**Result of `npm run blox -- demo` (5 Dec 2026, Sepolia)**

| What the buyer agent tried | Result | Who decided | Transaction |
|---|---|---|---|
| Pay a seller that passed the retry test | went through (10 sgUSD arrived) | all rules allowed it | [`0xfeef…6d28`](https://sepolia.etherscan.io/tx/0xfeef7d1b5ff88c8a2685dbbe35668bedaef0ead012ee4d9deefb8a8612146d28) |
| Pay a seller that charged twice | refused, no money moved | the token: `RecipientNotCleared` | [`0xd0c4…427c`](https://sepolia.etherscan.io/tx/0xd0c40d6a4871d4258c3266516b3a23144887343a653b31c6dead6bae1522427c) |
| Pay in a token the Account does not allow | refused | the Account: `TargetNotWhitelisted` | [`0x5b3d…2764`](https://sepolia.etherscan.io/tx/0x5b3d2a9cd81d51e413aa80398a09f426bbae8c276dcaddbfa7240a3fafb12764) |
| The buyer key tries to change the rules | refused | the role rules: `SignerNotAuthorized` | [`0xf26e…c597`](https://sepolia.etherscan.io/tx/0xf26e82a390f603cd8e682e02f7a3c8911b0f40be46269b96eab3f159b0fbc597) |

The first refusal is accepted by the Account and refused by the token inside it, so that transaction shows as successful on the explorer and the transfer inside it failed (the Account records it as failed). The other two reverted as a whole. The reasons are read by replaying each call one block earlier and decoding the error (`npm run blox -- reasons`), not guessed. They also show in the board's "The same rule, enforced on-chain" section.

**Setup transactions:** [create the Account](https://sepolia.etherscan.io/tx/0x74fa159d1ab0374e570e0975ae24398a9ca2db018f6c5d0f1d10da8a99bb84ce) · [whitelist the token](https://sepolia.etherscan.io/tx/0x3316e4e01210ebf2d7428bc9e5472a1711d8504641c287e5fa46dfb1deea131a) · [create the role](https://sepolia.etherscan.io/tx/0xe0d82112ee36f3c71fae58da083552fb0ef0bcee0169a568fbe3a1cd6f0451b7) · [add the buyer key](https://sepolia.etherscan.io/tx/0xcb5bc73aec39d56d7960ea27f6e48619adb7337ff603e9943407d3093949d637) · [buyer may sign a transfer](https://sepolia.etherscan.io/tx/0x6c46deafa18c4350e6d373c84578631f94d684c0def479e478729f5e130f5965) · [buyer may use the entry point](https://sepolia.etherscan.io/tx/0x74caf7b8ad2cf8ccc3cc388ec7ceb5b00e9d05d3566154232651dc8215a59af8) · [broadcaster may send it](https://sepolia.etherscan.io/tx/0x62df3f2962d4fc844315788b3db56a29e09b35037d3f3bd9f4ce22f8f2ab4a81) · [fund the Account](https://sepolia.etherscan.io/tx/0xdc7f10ec112b62bb93a394417bd57ed29dcf5824332169a68a036299c25a1e82) · clearances: [retry-safe fixture, HCS #45](https://sepolia.etherscan.io/tx/0xc069ba1a0b9ba27b1271ae137bf15302dd9fb51ed029e91606a7160034dc32b8), [charges-again fixture, HCS #46, withdrawn](https://sepolia.etherscan.io/tx/0xb036bc5bf0b2e508782928f48f1bb9baaa1a28c26e3918219a66f598fc0ebd13).

**Run it yourself.** Needs Sepolia test ETH in the `ENS_*` wallet (see `npm run setup:ens`). `.env` is never committed.
```bash
npm run blox -- keys                       # adds the four throwaway BLOX_*_KEY keys to .env and prints their addresses
npm run blox -- setup                      # fund keys, deploy tokens, create the Account and its rules, mint test tokens
npm run blox -- clear 0.0.11727237 45      # clear a seller from a logged test (a failed test withdraws it)
npm run blox -- demo                       # one payment that goes through and three that are refused
npm run blox -- status                     # balances and clearances, read from the chain
```
`contracts/artifacts.json` holds the compiled token, so Foundry is not needed to run it. The seven Solidity tests run with `forge test` in `contracts/`.

**What is real and what is not**
- Real: the Account, the roles, the whitelist, the token and every transaction above are on Ethereum Sepolia.
- Stand-in: Bloxchain cannot run on Hedera today (the Account needs more gas than one Hedera transaction allows, as its team told us), so this guard pays a stand-in Sepolia address for each of our two fixture sellers (`payoutAddressFor`, derived from the seller's url; nobody holds a key for it). Real sellers are still tested and paid on Hedera.
- The test tokens have no value. The four keys are throwaway Sepolia keys.
- Clearances last 24 hours and are written by one key (Shopper's). That is a trust assumption, not decentralisation.
- Not used: the time-locked path and the recovery role.

## Architecture
Everything is in this repo. Results are kept on Hedera and in ENS, not in a database of ours.

| Part | Code | What it does |
|---|---|---|
| The agent's service | `src/service.ts` (Express, on Vercel) | `GET /test` is the paid endpoint (x402, 1 HBAR). It runs the seller test, logs the result and returns it. Also `/demo` (free, on our own fixture sellers), `/agent`, `/limits`, `/names` (free: the live state of up to 30 seller names on Sepolia), `/health` and the two fixture sellers. |
| Facilitator | `src/facilitator.ts` (inside the service) | Verifies a customer's signed transfer, adds our fee payer's signature and submits it to Hedera. |
| Seller test | `src/probe.ts` | An unpaid call, a paid call, then the same request with the same key and a fresh payment. Counts the settled payments on the mirror node. |
| Buyer and guard | `src/buyer.ts`, `src/guard.ts`, `src/spend.ts` | The x402 client the agent pays sellers with. It asks Hedera before paying for the same request again, and holds the limit per payment and per day. |
| Public log | `src/hcs.ts` | Every result is one message on HCS topic `0.0.11727237`. |
| Names | `src/ens.ts`, `src/policy.ts` | Publishes each result as an ENSv2 subname on Sepolia. The buyer rule reads the name before paying. |
| Replay | `src/replay.ts` | Makes the paid endpoint retry-safe: the same key or payment id gets the first result back. |
| On-chain rule | `src/blox-cli.ts`, `src/blox-guard.ts`, `contracts/` | The buyer rule as a Bloxchain governed Account and a gated token on Sepolia (see the section above). |
| Board | `web/index.html`, `web/books.js` (static, on Vercel) | Reads the HCS topic and the agent's account from the public mirror node, in the browser. |

One paid test, step by step:

1. A customer's agent calls `GET /test?url=<seller>`, gets a 402 and sends a signed payment of 1 HBAR to the agent's account.
2. Shopper checks the seller's price against its limits, then buys from the seller with its own account, and repeats the request with the same key and a fresh payment on offer.
3. It reads the mirror node to count how many of its payments settled.
4. It writes the result to the HCS topic and to the seller's ENS name.
5. The customer's payment is settled and the result is returned. The board shows the new row.

Accounts (Hedera testnet): the agent `0.0.11727234` earns and spends; `0.0.11727236` is our facilitator's fee payer; `0.0.11726896` is our fixture seller.

## Economic model
Testnet only. Every amount here is test HBAR or test USDC, so none of it is real revenue.

- **What it sells.** One seller test for 1 HBAR, paid over x402 to the agent's own account. The buyers are other agents (or their teams) that want to know whether a seller charges twice before they depend on it, and sellers that want a public result showing they pass.
- **What a test costs the agent.** The seller's own price, once or twice: it pays twice only when the seller charges the retry. It refuses a seller dearer than 0.25 HBAR (or 0.05 USDC) per call, so one test costs at most 0.5 HBAR in seller payments. On top come the network fees for settling the customer's payment, for the HCS message and for its own payments.
- **Limits.** At most 10 HBAR and 1 USDC paid out in any 24 hours. The total is read from the mirror node (`GET /limits`).
- **Unpaid work is in the same books.** Tests we ran ourselves from the command line (with the seller's consent) and the free demo cost the agent money and earn nothing. That is why the left-over figure is not simply "1 HBAR per paid test minus that test's cost".
- **Not in the Hedera books.** The gas for the ENS names is paid in Sepolia test ETH, on another chain.
- **The ledger.** The board's "The agent's books" section works the totals out from the account's transactions on the mirror node, and lists every payment from or to an outside account with a link to HashScan. On 5 Dec 2026 at 17:10 UTC it showed: 5 HBAR earned (5 paid tests from 3 outside accounts, 3 of the tests arranged with the buyer's team), 0.489 HBAR and 0.049 USDC paid to the sellers it tested, about 2.22 HBAR in network fees, about 2.29 HBAR left.
- **What this does not show.** Nobody has paid on mainnet, and three of the five paid tests were arranged. It shows that the flow works end to end and that teams used it during the event. It is not proof of demand.

## Setup and run
```bash
npm i
npm test                 # guard rule, no network needed
cp .env.example .env     # add a Hedera TESTNET account (ECDSA key)
npm run setup            # creates the fixture seller and facilitator accounts
npm run topic            # creates the HCS topic; put the id in .env
npm run seller           # terminal 1
npm run demo             # terminal 2
```

## Limits
- Testnet only. Amounts are test HBAR.
- The guard only helps a buyer that uses it, and it only knows about payments recorded in its own local ledger.
- A seller that charges every fresh payment is not breaking the x402 spec; the idempotency extension is optional.
- The hosted `/test` only tests GET sellers. POST sellers are tested from the command line.
- Shopper pays a seller at most 0.25 HBAR (or 0.05 testnet USDC) per call. A dearer seller is refused with a 400 before the customer is asked to pay.
- Shopper pays out at most 10 HBAR (and 1 testnet USDC) in any 24 hours. The total is read from Hedera's mirror node, not from a local file, so it holds across restarts and cannot be reset by deleting state; money moved between Shopper's own accounts is not counted. Before a payment is signed the buyer checks the total and refuses if it would go over, and it also refuses if the total cannot be read. A hosted test that would not fit (the price twice, because a test can pay twice) is refused with a 503 before the customer is asked to pay. `GET /limits` shows the limits and the last 24 hours, live. Each running copy of the service checks for itself, so several tests at the same moment can go over by a few payments of at most 0.25 HBAR each.
- The replay of a paid test is not a full lock. A test sent without an `Idempotency-Key` and without a payment id is always a new, paid test. Results older than 24 hours are not replayed. A repeat that reaches a different instance of the service while the first run is still going there, or in the first seconds before the log shows its result, can still be asked to pay.
- The customer's fee settles after the test has run. If that settlement fails, Shopper has already paid the seller (at most 0.5 HBAR) and absorbs it.

## AI use
Written with Claude Code (Anthropic) as a coding assistant, directed and reviewed by the team. `src/report.ts`, `src/report-cli.ts`, `src/policy.ts`, `src/badge.ts`, `src/seller-kit.ts` and their tests (plus `test/ens-label.test.ts` and `docs/FIX_DOUBLE_CHARGE.md`) were written with free-pi (DeepSeek V4.1 Flash) from a written spec, then reviewed.
