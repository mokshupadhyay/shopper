# Demo video: script and notes

Draft written Fri 4 Dec 2026. Numbers come from the live board on that day; re-check every number on the day of recording.

## Rules for this event (ETHGlobal Agentic Markets)

- 2 to 4 minutes, 720p or better.
- Real human voice. No text-to-speech, no music, no speed-up, no phone recording of a screen.
- Uploaded on ethglobal.com, not as a link.
- Intro of 20 seconds at most. Cut the waiting. Say what is happening on screen while it happens.
- Hedera prize: the video must show the agent earning and spending. ENS prize: it must be obvious what the name is for, and the live demo link must work, because a video alone does not qualify.
- The full checklist is in `docs/SUBMISSION.md`.

## What the ENS team said they want (ENSv2 workshop, 4 Dec)

Source: the recording at https://youtube.com/live/r5LvGGjNU3w, read from its auto-generated on-screen captions, so the wording is approximate. No judging criteria were stated.

- **Prem (25:55 to 28:50): an ENS name that just says "I am an agent" is not enough.** His question was why anyone would want to use it. He wants an agent that does something people want, uses several standards together, and maps to names in its own custom registry.
  - How we use this: Shopper does real work (it tests sellers as a paying customer), other teams paid for it, and every result is a name in our own registry. Say this plainly in the ENS scene.
- **Kevin, ENS Labs (26:50 to 27:46): the permission system guarantees who can change a name, nothing more.** It does not stop an agent spending money or misbehaving. He has seen projects assume it does.
  - How we use this: our name only tells a buyer what our test found. It does not make a seller safe. Keep saying "test result". Never say "guarantee", "safe seller" or "verified seller".
- Slides in the agent half listed the records ENS expects on an agent's name: description, `agent-context`, `agent-endpoint[...]` (ENSIP-26). `x402shopper.eth` now carries these.

## What Particle CS needs (prize page, read 5 Dec)

- The video shows an allowed action and a rejected action, enforced on-chain.
- Say plainly which part decides: the Account (whitelist, roles) or our gated token (cleared sellers).
- Say the limit once: Bloxchain cannot run on Hedera today, so this part pays stand-in Sepolia addresses for the two fixture sellers with a no-value test token.

## What the organiser said at the opening ceremony (3 Dec)

Source: the recording at https://www.youtube.com/watch?v=Yyd6BGh3c-E, read from its YouTube transcript.

- The demo video is required and at most 4 minutes. Editing, cutting and switching tabs are allowed. Make it clear it is your project, how it works and what matters.
- AI tools are allowed; you must explain how you used them.
- At submission you choose a judging track: partner prizes only (reviewed by the sponsors, no call), or finalist judging (round 1 reviewed without a call, round 2 a live Zoom call on Monday 7 Dec at 12:00 ET where the team demos and answers questions).
- Partner prizes: each sponsor reviews everyone who applied for its prize. "The more details you submit in your description, the better your odds": say exactly how each sponsor's technology is used.
- To be a finalist: the repo must be auditable (he named pull requests, a branch for changes and small commits), and the project must be deployed so "somebody should be able to use what you built without needing anything from you". Up to 10 finalists: 7 from scratch, 3 continuity.
  - How we use this: the board has a free "Try it yourself" button (no wallet). Show it in the video.

## What the x402 workshop said (2 Dec, Kevin Jones, BuidlGuidl)

Source: https://www.youtube.com/watch?v=-otwPFy2JX4, read from its YouTube transcript. The speaker is not a judge, as far as we know.

- His summary: "pay with x402, trust with ERC-8004".
- He said one reason people do not give an AI a wallet is that "they don't know that the agent's actually paying someone reliable". That is the problem Shopper works on; it is a fair line to open the video with, in our own words.
- His demo buyer had three guard rails: a limit per payment, a limit per day, and a list of allowed sellers. Shopper's buyer has a limit per payment, the ENS check on the seller and, since 5 Dec, a limit per day whose total is read from Hedera (`GET /limits` on the service shows it live).
- The talk did not mention retries, duplicate charges or idempotency at all.

## Script (about 3 minutes 40; the limit is 4)

| Time | On screen | Say |
|---|---|---|
| 0:00 to 0:20 | Board headline | "When an AI agent pays for something and the answer gets lost, it retries. If the seller treats that as a new order, the agent pays twice. Shopper finds out which sellers do that." |
| 0:20 to 0:50 | The two receipts, then click "Try it yourself" on the board | "Same request, same lost answer. A standard x402 client pays twice. With our guard it asks Hedera first: the first payment already settled, so it does not pay again." |
| 0:50 to 1:30 | Seller cards, then the "Every test we ran" table | "We did not test our own code. We bought from other teams' agents at this hackathon, with their consent. Most charged twice on the first try. Several fixed it, some within minutes, and passed a re-test. Every payment is a link you can check on Hedera." |
| 1:30 to 2:10 | The board's "Shopper's own name" panel (the records of `x402shopper.eth`), then `npm run ens -- buy` on a revoked name and on a valid one | "Shopper has its own ENS name, in its own ENSv2 registry. The name says what the agent does and where to reach it. Each tested seller is a subname that carries the test result and expires after a day. Before paying, a buyer reads it. This one is revoked: the buyer refuses and signs nothing. This one is current: it pays. The name is a test result, not a promise about the seller." |
| 2:10 to 2:45 | Income tile, then scroll to "The agent's books" | "Teams pay one HBAR for a test through x402. These paid tests came from outside accounts. Some were arranged with the other team, and the board labels those. These are the agent's books, worked out from its account on Hedera and not from our own log: what it earned, what it paid the sellers it tested, the network fees, and what is left. Every payment is listed below, in and out, each with a link to Hedera. (Click one earned line and one paid line so HashScan opens.) The paid endpoint also passes its own test: a repeated request gets the first result back and is not charged again." (On 5 Dec at 17:10 UTC the board showed 5 paid tests, 3 of them arranged; earned 5 HBAR, paid to sellers 0.489 HBAR and 0.049 USDC, network fees about 2.22 HBAR, left over about 2.29 HBAR. Say the numbers it shows on the day.) |
| 2:45 to 3:20 | The board's "The same rule, enforced on-chain" section, then open the allowed transaction and the "charged twice" refusal on Etherscan | "The same buyer rule also runs on-chain, in a governed Account from Bloxchain on Sepolia. A buyer key can ask the Account to pay; the Account and a gated token decide. This seller passed its retry test, so the payment goes through. This one charged twice, so the token refuses it. The Account also refuses a token that is not on its list, and refuses the buyer key when it tries to change the rules. Bloxchain cannot run on Hedera yet, so this part pays stand-in addresses for our two test sellers with a test token." |
| 3:20 to 3:40 | GitHub repo, the fix page | "It is open source and testnet only, with a one-page fix any seller can copy." |

## Before recording

- Re-run the tests on the live sellers so their names show "Active" (they expire after 24 hours).
- Replace "most" and "several" in scene 3 with the exact counts from the board.
- Do not say "first", "only" or "guarantee".
- Particle CS scene: open the two Etherscan transactions in tabs before recording (links are in the README and on the board). If the video runs over 4:00, cut the fix-page scene first, then shorten this one to the allowed and the "charged twice" cases.
- Do not call the left-over figure "profit" without saying it is testnet money. The books change with every test the agent runs (each one adds fees and a payment to the seller), so read the numbers off the board while recording. Money that moved between our own accounts and the faucet's USDC are left out, and the note under the table says how much.
- For Rhizo: say the seller cannot store answers, so it charges again by design. Do not call it broken.
- Close the Hedera Portal tab and any tab that shows a key before recording.
- Record once, in one sitting, in your own voice. Upload early.
- Say in one sentence why another agent would pay for this: it finds out for 1 HBAR whether a seller will charge it twice, before it depends on that seller. A mentor in the Discord gave another team this advice on 5 Dec: show clearly why another agent would pay.
- If we pick finalist judging, be ready to show the same flow live in 4 minutes.
