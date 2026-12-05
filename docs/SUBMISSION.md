# Submission text (draft)

Draft written Sat 5 Dec 2026 for the ETHGlobal Agentic Markets project page. Numbers are from the live board on 5 Dec 2026 at 14:04 UTC. Re-check every number on the board before pasting. Moksh fills in and submits the form himself.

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

- We tested 6 seller endpoints from 5 other teams, each with the team's consent.
- 4 charged twice on the first test. 3 of those shipped a fix and passed a re-test. The fourth sells LLM answers it cannot store, so it charges again by design.
- Three outside agents paid Shopper 1 HBAR per test over x402: 5 paid tests, 5 HBAR. Three of the five were arranged with the buyer's team, and the board labels those.
- The board shows the agent's books, worked out from its account on Hedera's mirror node: 5 HBAR earned, 0.389 HBAR and 0.024 USDC paid to the sellers it tested, about 2.13 HBAR in network fees, about 2.48 HBAR left. All of it is testnet money.

Shopper also has a buyer-side guard. Before paying for the same request again it asks Hedera whether the earlier payment settled. A Hedera transaction id can only settle inside its validity window, so the answer is always one of: paid, wait, or safe to pay again.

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
- Each tested seller is a subname that carries the result as text records and expires after 24 hours. A failed re-test unregisters the name.
- The agent describes itself with the ENSIP-26 agent records (`agent-context`, `agent-endpoint[web]`, `agent-endpoint[x402]`).
- A buyer reads the registry state first, then the records, and refuses a seller whose name is missing, expired, revoked or not retry-safe. We found that after expiry the resolver still returned the old record, which is why the registry state is read first.

Tests: 235 unit tests (vitest) and a type check. Changes went in as pull requests with small commits.

One thing worth noting: a seller that charges every fresh payment is not breaking the x402 spec. The idempotency extension is optional. The board says so, and it shows whether a seller's 402 declares the extension.

## AI use

Written with Claude Code (Anthropic) as a coding assistant, directed and reviewed by the team. Some files were written with free-pi (DeepSeek V4.1 Flash) from a written spec and then reviewed; the README lists them.

## Prizes to apply for

- Hedera: Most Profitable Agent
- ENS: Best Integration of AI Agents with ENSv2

## Before pasting

- Re-check the counts and the books on the board. The fee and left-over figures change with every test the agent runs.
- Do not add "first", "only" or "guarantee".
- If the form has a length limit, cut from the "How it's made" bullets, not from the numbers.
