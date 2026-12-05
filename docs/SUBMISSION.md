# Submission text (draft)

Draft written Sat 5 Dec 2026 for the ETHGlobal Agentic Markets project page. Numbers are from the live board on 5 Dec 2026 at 17:10 UTC. Re-check every number on the board before pasting. Moksh fills in and submits the form himself.

## Submission checklist (from the organisers)

Sources: the organiser's post in the Discord information channel (5 Dec 2026, 10:08 UTC), the "Judging and Rules" page and the prize pages on ethglobal.com, all read on 5 Dec 2026. Read them again on the day if anything looks different.

The form

- [ ] Submit by **Sun 6 Dec 2026, 12:00 pm ET (22:30 IST)**. Our own target is 17:00 IST.
- [ ] Editing is allowed until the deadline and re-submitting is unlimited. **Press Submit after every edit**, or the edit is not saved.
- [ ] Needed: title, short description, description, repo link, demo link and the video. The video is mandatory.
- [ ] Last step: up to 3 partner prizes (we apply for Hedera, ENS and Particle CS). For each one the form asks how we used their technology, for feedback, and for comments. The text is under "Partner prize answers" below.
- [x] Judging option: **"Partner Prizes Only"** (decided by Moksh on 5 Dec 2026: he cannot join the Monday call).
- [x] Track: **from scratch** (confirmed by Moksh on 5 Dec 2026). The ENS prize is closed to Continuity projects (answer in #agentic-markets-chat, 5 Dec 16:51 UTC). If the page shows a track mismatch, go through the submission steps again to fix it.
- [ ] Team: only staked and confirmed hackers can be on the team. Check that Vivek shows as confirmed.
- [ ] If the page says "Your repositories have failed the following checks", read the message. Submitting is still possible and the organisers re-check.
- [ ] It worked when the page shows confetti and "You Did It".

The video (the upload fails, or the video is rejected, otherwise)

- [ ] 2 to 4 minutes. The Hedera prize allows 5, but the event limit is 4.
- [ ] 720p or better.
- [ ] Your own voice, clear, no noise or echo. No background music. No text-to-speech or AI voice-over.
- [ ] Not sped up. Not a phone recording of a screen. Not music and text in place of talking.
- [ ] Intro of 20 seconds at most, then the project working. Cut the waiting. A slide has 4 bullets at most.
- [ ] Say what is happening on screen while it happens (organiser's advice in the mentorship channel, 5 Dec).
- [ ] Upload early.

The repo

- [x] All work was done after the event opened (3 Dec 2026). The first commit is from 4 Dec.
- [x] Small commits and pull requests. The first commit is large only because of `package-lock.json`.
- [x] Libraries are named in the README and `package.json`.
- [x] Particle CS: `FEEDBACK.md` is at the root of the repo.
- [x] Particle CS: Moksh sent the Bloxchain Builder Feedback Form on 5 Dec 2026 (he confirmed in chat). Original note: **Moksh sends the Bloxchain Builder Feedback Form** (repo URL plus the link to `FEEDBACK.md`), and the submission text says it was sent. See "Particle CS: feedback form" below.
- [ ] AI use is documented with the files and parts it touched. See "AI use" below: Moksh confirms the wording.
- [ ] The rules say a project built from written specs must include the specs, prompts and planning notes in the repo. The specs given to free-pi are not in the repo. See "Open decisions".

How it is judged

- Round 1 is read without a call. The criteria are technicality, originality, practicality, usability and wow factor.
- Finalists get a live call: 4 minutes of demo and 3 minutes of questions (what inspired it, which tools and why, which problems we solved). It must be possible to show the project working live.

## Prize requirements and where we stand

Hedera, "Most Profitable Agent"

| Requirement | Where we stand (5 Dec 2026) |
|---|---|
| An agent with its own Hedera account that earns and spends | Yes. `0.0.11727234` was paid for 5 tests and paid the sellers it tested. |
| A revenue and cost ledger for the demo period, with transactions viewable on HashScan | Yes. "The agent's books" on the board, with one line per payment linked to HashScan. |
| Revenue from counterparties other than the builder | Yes, with a caveat we state ourselves: 3 outside accounts, and 3 of the 5 paid tests were arranged with the buyer's team. Our own accounts are left out of income. |
| Public repo with a README covering setup, architecture and the economic model | Yes. The README has those three sections. |
| Demo video showing the agent earning and spending | To do on Sunday. Show the books and one payment in each direction. |
| Extra: mainnet with real revenue | No. Testnet only. |
| Extra: earning from other teams' agents during the hackathon | Yes. |
| Extra: revenue and cost ledger published on HCS | Partly. Every test, with its payments and who paid for it, is on HCS topic `0.0.11727237`. The totals are worked out from the account's transactions. |
| Extra: discoverable through UCP or a directory | No. |
| Extra: on-chain identity with ERC-8004 or HCS-14 | No. The agent's identity is its ENS name. |

ENS, "Best Integration of AI Agents with ENSv2"

| Requirement | Where we stand (5 Dec 2026) |
|---|---|
| It is obvious how ENS improves the agent's identity or discoverability, not a cosmetic add-on | Yes. A buyer reads the seller's name before paying and refuses when it is missing, expired, revoked or not retry-safe. The agent's own name carries the ENSIP-26 records. |
| Names registered on Sepolia or mainnet, and they resolve | Sepolia. Seller names expire after 24 hours by design. For judging, the latest results were re-published on 6 Dec 2026 (00:51 to 00:58 IST) with a 72 hour expiry, so the 10 names are Active until about 9 Dec 01:00 IST. If judges may look later, re-run `npm run ens -- publish 0.0.11727237 <seq> 72` (no new test needed). |
| The demo works, with no hard-coded values | Yes. The board reads the agent's records live from Sepolia through `GET /agent`. |
| A link to a working live demo (a video alone does not qualify) | https://shopper-board-pink.vercel.app |
| Bonus: mainnet | No. |

Particle CS, "Best Governed Agentic App with Bloxchain Protocol"

| Requirement | Where we stand (5 Dec 2026) |
|---|---|
| Latest public `@bloxchain/contracts` and `@bloxchain/sdk`, official deployment addresses | Yes: `@bloxchain/sdk` 2.0.2 and `@bloxchain/contracts` 2.0.0, official addresses resolved with `resolveOfficialNetwork` and `assertNetworkIsOfficial`. |
| At least one governed Account on a supported network | Yes: Ethereum Sepolia, `0xaf1F2995Dd0A9277298A1Bf8E1fFc706D6Ad0eAC`, created with `cloneBlox`. |
| Repo shows setup, architecture and explorer links | Yes: README section "The same rule on-chain", with the setup and every transaction linked on Etherscan. |
| The video shows an allowed and a rejected action | To do on Sunday. Show the board section "The same rule, enforced on-chain" and open one allowed and one refused transaction. |
| `FEEDBACK.md` at the root of the repo | Yes. |
| Feedback form sent | Yes: Moksh sent it on 5 Dec 2026. Keep the sentence "feedback form sent" in the Particle CS answer. |

## Links

- Demo: https://shopper-board-pink.vercel.app
- Code: https://github.com/mokshupadhyay/shopper
- Paid service: https://shopper-service-xi.vercel.app

## Short description (100 characters at most)

Buys from x402 sellers as a real customer and records on Hedera if a retry gets charged twice.

## Description

When an AI agent pays an x402 seller and the answer is lost, the agent retries. Many sellers treat the retry as a new order, so the agent pays twice for one thing.

Shopper is an agent that finds out which sellers do this. It pays a seller its normal price, repeats the same request with the same idempotency key and a fresh payment on offer, and checks on Hedera how many payments settled. Every result goes to a public Hedera Consensus Service topic and to an ENSv2 name that a buyer can read before paying.

What happened during the hackathon (Hedera testnet, 5 Dec 2026):

- We tested 9 seller endpoints from 8 other teams, each with the team's consent. (Re-check the 8 against the board and the Discord notes before pasting: the board shows the 9 endpoints, not the team count.)
- 4 charged twice on the first test. 3 of those shipped a fix and passed a re-test. The fourth sells LLM answers it cannot store, so it charges again by design.
- Three outside agents paid Shopper 1 HBAR per test over x402: 5 paid tests, 5 HBAR. Three of the five were arranged with the buyer's team, and the board labels those.
- The board shows the agent's books, worked out from its account on Hedera's mirror node, with every payment linked to HashScan: 5 HBAR earned, 0.489 HBAR and 0.054 USDC paid to the sellers it tested, about 2.27 HBAR in network fees, about 2.24 HBAR left (read from the board on 6 Dec 2026). All of it is testnet money. The fees and the left-over figure move with every test, including the free demo runs, so re-read them on the board just before pasting.

Shopper also has a buyer-side guard. Before paying for the same request again it asks Hedera whether the earlier payment settled. A Hedera transaction id can only settle inside its validity window, so the answer is always one of: paid, wait, or safe to pay again.

The same buyer rule also runs on-chain. In a governed Account from Bloxchain Protocol on Ethereum Sepolia, a buyer key can ask to pay a seller, and a gated token pays only sellers Shopper has cleared after a passed test. In our run a payment to a seller that passed went through, and three attempts were refused on-chain: a seller that charged twice, a token the Account does not allow, and the buyer key trying to change the rules. Bloxchain cannot run on Hedera today, so this part pays stand-in Sepolia addresses for our two fixture sellers with a test token that has no value.

Anyone can try it without a wallet: the "Try it yourself" button on the board runs the test on our own two test sellers. Sellers get a one-page fix they can copy (docs/FIX_DOUBLE_CHARGE.md).

It is testnet only and was built during the event. A result is what our test found on that day. It is not a promise about the seller.

## How it's made

TypeScript on Node, Express for the service, one static HTML page for the board. Both run on Vercel.

Hedera:

- Payments use x402 v2 with the `@x402/hedera` exact scheme, in HBAR and in testnet USDC (an HTS token). We run our own facilitator account that pays the network fee.
- Every test is one message on HCS topic 0.0.11727237. The board has no backend: it reads the topic and the agent's account from the public mirror node in the browser, so what it shows is what is on Hedera.
- The guard and the test both read the mirror node to see which payments settled. A mirror node error is never read as "not paid".
- The agent has a limit per payment and a limit per day. The daily total is read from Hedera, not from a local file.
- The paid endpoint passes its own test. A repeat with the same `Idempotency-Key`, or the same id in the x402 `payment-identifier` extension, gets the first result back and is not charged again.

ENS (ENSv2 on Sepolia):

- Shopper owns `x402shopper.eth` with its own registry and its own permissioned resolver.
- Each tested seller is a subname that carries the result as text records and expires after 24 hours (72 hours for the judging copy, published 6 Dec 2026). A failed re-test unregisters the name.
- The agent describes itself with the ENSIP-26 agent records (`agent-context`, `agent-endpoint[web]`, `agent-endpoint[x402]`).
- A buyer reads the registry state first, then the records, and refuses a seller whose name is missing, expired, revoked or not retry-safe. We found that after expiry the resolver still returned the old record, which is why the registry state is read first.

Bloxchain Protocol (Ethereum Sepolia, `@bloxchain/sdk` 2.0.2, `@bloxchain/contracts` 2.0.0):

- One governed Account (`cloneBlox`) holds a test token. A `BUYER_AGENT` role may sign a governed transfer and nothing else, the broadcaster key sends it, and only the owner key can change the rules.
- The Account's whitelist allows one token. Bloxchain's whitelist is per (token, function) and cannot limit who is paid, so our own token (`contracts/ShopperGateUSD.sol`) pays only addresses Shopper has cleared, with an expiry. Shopper clears a seller with the same `decide()` the buyer uses on Hedera.
- Four refusals and one allowed payment are on-chain and linked in the README. Refusal reasons are read by replaying each call one block earlier and decoding the error with the exact signatures from the Bloxchain ABIs.
- `FEEDBACK.md` lists what we hit (gas envelopes too low on Sepolia, a role batch that failed inside, ESM-only exports, doc imports that do not resolve).

Tests: 279 unit tests (vitest), seven Solidity tests and a type check. Changes went in as pull requests with small commits.

One thing worth noting: a seller that charges every fresh payment is not breaking the x402 spec. The idempotency extension is optional. The board says so, and it shows whether a seller's 402 declares the extension.

## AI use

The rules ask for "where and how AI tools were used", down to the files. Draft, for Moksh to check and finish in his own words:

- Claude Code (Anthropic) was used as a coding assistant on the code, tests, board page and docs in `src/`, `test/`, `web/`, `scripts/` and `docs/`. It wrote code and tests from the team's instructions and ran the checks.
- free-pi (DeepSeek V4.1 Flash) wrote `src/report.ts`, `src/report-cli.ts`, `src/policy.ts`, `src/badge.ts`, `src/seller-kit.ts` and their tests, plus `test/ens-label.test.ts` and `docs/FIX_DOUBLE_CHARGE.md`, from a written spec.
- What the team did: **Moksh to write this part.** Only list what is true, for example: who chose the problem and the rules, who talked to the other teams, who set up the accounts and wallets, what was reviewed and how.
- Say also whether any image, voice or video was made with AI. The video must be a real voice.

## ETHGlobal form, step by step

Read from the project page on 5 Dec 2026 (23:40 IST). The page says "You cannot submit your project yet, but you can start filling out some information". It does not say why or when that changes, so look again on Sunday morning. Steps on the left: Project details, Images, Tech stack, Track & prizes, Video, Future, Final.

| Step | What to put | Status |
|---|---|---|
| Project name | Shopper | To fill |
| Category | Artificial Intelligence (already chosen) | Done |
| Emoji | Your choice | To fill |
| Demo link | https://shopper-board-pink.vercel.app | To fill |
| Short description | "Short description (100 characters at most)" below. It is 94 characters. | To fill |
| Description | The "Description" section below (about 2,600 characters, the form needs at least 280). | To fill |
| How it's made | The "How it's made" section below (about 2,900 characters, at least 280). If the form cuts it, trim the bullets, not the numbers. | To fill |
| GitHub repository | `mokshupadhyay/shopper` (public) | To fill |
| Images | Take them on Sunday after the final ENS publish, so the names show Active: (1) top of the board with the stat tiles, (2) the seller cards, (3) the agent's books, (4) the on-chain section, (5) the ENS names table. Claude can take them; you upload. | To do on Sunday |
| Tech stack | TypeScript, Node.js, Express, Vercel, Hedera (HCS, HTS, mirror node), x402 (`@x402/hedera`), Hiero SDK, ENSv2 and ENSIP-26 (Sepolia), Bloxchain Protocol (`@bloxchain/sdk`, `@bloxchain/contracts`), Solidity, Foundry, viem, vitest | To fill |
| Track & prizes | Hedera: Most Profitable Agent. ENS: Best Integration of AI Agents with ENSv2. Particle CS: Best Governed Agentic App with Bloxchain Protocol. Judging: Partner Prizes Only. | To fill |
| Video | 2 to 4 minutes, your own voice. The checklist shows this step as complete already; check it. | Check |
| Future | Draft below. Edit freely. | To fill |
| Final | Read everything once, then **Submit**. Press Submit again after every later edit. | Last |

Future (draft, edit freely; nothing here is promised):

> If we keep building: a one-call check any seller can run before launch, with a pass or fail badge to show; a small buyer library that reads the seller's ENS name before paying; more kinds of retry (timeouts, partial answers); and mainnet only if sellers agree, because testing spends real money. Today it is testnet only.

Dry run of the video's buyer scene (5 Dec 2026, our own fixtures, `npm run ens -- buy <url>`): the retry-safe fixture's name is **revoked**, so the buyer refuses and signs nothing (this is the "revoked" scene). The charges-again fixture has **no name**, so the buyer refuses ("no-record"). For the "it pays" scene, publish the passed fixture test first: `npm run ens -- publish 0.0.11727237 45`, then run `buy` again.

## Partner prize answers

Paste one block per prize on the last step of the form. Check each sentence is still true first.

### Hedera: how we used it

- The agent has its own Hedera account (`0.0.11727234`). It is paid 1 HBAR per test over x402 (`@x402/hedera`, exact scheme) and pays the sellers it tests in HBAR or in testnet USDC, an HTS token. We run our own facilitator, whose account pays the network fee.
- Every test result is one message on Hedera Consensus Service topic `0.0.11727237`.
- The test, the buyer's guard, the daily spending limit and the books all read the mirror node. A Hedera transaction id can only settle inside its validity window, so "did my earlier payment settle?" always has an answer: paid, wait, or safe to pay again.
- The board has no backend. It reads the topic and the agent's account from the mirror node in the browser, and links every payment to HashScan.

### Hedera: feedback

- A fee payer in the x402 flow worked well: a customer needs no HBAR for fees, and the transaction id is known before the payment is sent. That is what makes our guard possible.
- Mirror node: following `links.next` on the transactions list with `order=asc` gave us empty pages. `order=desc` with a `timestamp=gte:` bound worked, so we use that.
- `@x402/hedera` does not re-export the topic classes. We import them from the same SDK copy it depends on, and pin that version.
- 4 of the 9 seller endpoints we tested charged twice on a retried request. A short idempotency example in the x402 on Hedera guide (the `payment-identifier` extension, or an `Idempotency-Key`) would prevent most of that.

### ENS: how we used it

- Shopper owns `x402shopper.eth` on ENSv2 Sepolia, with its own registry and its own permissioned resolver.
- Each tested seller is a subname that carries the test result as text records and expires after 24 hours. A failed re-test unregisters the name. For judging we re-published the latest result of each seller that has a name (and of our two fixtures) on 6 Dec 2026, 00:51 to 00:58 IST, with a 72 hour expiry instead of 24, without running any new test; those names read Active until 9 Dec, about 00:51 to 00:58 IST.
- A buyer agent reads the name before paying: the registry state first, then the records. It refuses a seller whose name is missing, expired, revoked or not retry-safe.
- The agent describes itself with the ENSIP-26 records (`agent-context`, `agent-endpoint[web]`, `agent-endpoint[x402]`). The board reads them live.

### ENS: feedback

- Our own registry with a permissioned resolver made per-seller names with an expiry simple to build.
- After a name expired or was unregistered, the resolver still returned the old text records. A client that reads only the records would trust a revoked result, so we read the registry state first. A note in the docs would help.
- Registering a name right after unregistering it was refused in the dry run (error `0xdef545a4`) until the RPC caught up. We now repeat the dry run up to 5 times, 3 seconds apart.
- ENSIP-26 lists `mcp`, `a2a` and `web` as endpoint protocols. An agent reached by a paid HTTP call has no listed value; we used `agent-endpoint[x402]`.

### Particle CS: how we used Bloxchain Protocol

- We put Shopper's buyer rule on-chain on Ethereum Sepolia with `@bloxchain/sdk` 2.0.2 and `@bloxchain/contracts` 2.0.0 and the official addresses. One governed Account (`cloneBlox`, `0xaf1F2995Dd0A9277298A1Bf8E1fFc706D6Ad0eAC`) holds a test token. A `BUYER_AGENT` role can sign a governed transfer and nothing else. The broadcaster key sends it. Only the owner key can change the rules.
- One allowed payment and three refused actions are on-chain: a payment to a seller that passed the retry test went through; a payment to a seller that charged twice, a payment in a token the Account does not allow (`TargetNotWhitelisted`), and the buyer key trying to change the rules (`SignerNotAuthorized`) were refused. All transactions are linked in the README and on the board.
- Bloxchain's whitelist is per (token, function) and cannot limit who is paid, so our own gated token holds the "who" rule and the Account holds "which token, which key, who edits the rules".
- Limit: Bloxchain cannot run on Hedera today, so this part pays stand-in Sepolia addresses for our two fixture sellers with a no-value test token.

### Particle CS: feedback

See `FEEDBACK.md` at the root of the repo (10 numbered items with what happened, what we did and a suggestion), and the Bloxchain Builder Feedback Form, which Moksh sends with the repo URL and the link to `FEEDBACK.md`.

## Prizes to apply for

- Hedera: Most Profitable Agent
- ENS: Best Integration of AI Agents with ENSv2
- Particle CS: Best Governed Agentic App with Bloxchain Protocol

## Particle CS: feedback form

The prize asks every team to send the Bloxchain Builder Feedback Form. Moksh sends it himself. Give it the repo URL (https://github.com/mokshupadhyay/shopper) and the link to the feedback file (https://github.com/mokshupadhyay/shopper/blob/main/FEEDBACK.md). Then tick the box above and keep the sentence "Feedback form sent" in the Particle CS answer only if it is true.

## Open decisions (Moksh)

1. Judging option: decided, "Partner Prizes Only" (no live call). If Moksh changes his mind: "Finalist and Partner Prizes" means a live call on Mon 7 Dec at 12:00 ET (22:30 IST), 4 minutes of demo and 3 of questions.
2. The "what the team did" part of the AI section.
3. The specs and prompts given to free-pi were not saved as files. Either add them to the repo (for example `docs/specs/`) or say in the AI section that they were given as chat prompts.
4. Vivek: staked and confirmed on the team page?
5. Seller names expire after 24 hours; the judging copy lasts 72 hours (see 7). Decide whether to re-publish again on Mon 7 Dec so they stay Active while judges look.
7. ENS names expire 24 hours after publishing, so by the time judges look (from Mon 7 Dec) most show "Expired". Options: (a) re-publish the latest result of every seller on Sunday with a 24-hour expiry, (b) re-publish with a longer expiry, for example 72 hours, and say so openly, (c) re-test the sellers (each third-party test needs Moksh's yes). `npm run ens -- publish 0.0.11727237 <seq> <hours>` does (a) and (b) without testing anyone.
   **Decided 5 Dec 2026 (Moksh): option (b), 72 hours, and say so openly. Done 6 Dec 2026, 00:51 to 00:58 IST** (`npm run ens -- publish 0.0.11727237 <seq> 72` for each seller's latest result, no new tests; one run reverted at first and was repeated). The sentence is in the README and in the ENS paragraph of the submission text above. If judges look after 9 Dec, re-run the same command.
6. The Bloxchain clearances on the gated token last 24 hours (the fixture clearance ends Sun 6 Dec 22:00 IST). The saved results and the transactions do not change, so the board section stays. Run `npm run blox -- clear 0.0.11727237 <seq>` again only if you want to show a live payment in the video.

## Before pasting

- Re-check the counts and the books on the board. The fee and left-over figures change with every test the agent runs.
- Do not add "first", "only" or "guarantee".
- If the form has a length limit, cut from the "How it's made" bullets, not from the numbers.
