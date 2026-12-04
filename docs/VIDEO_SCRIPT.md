# Demo video: script and notes

Draft written Fri 4 Dec 2026. Numbers come from the live board on that day; re-check every number on the day of recording.

## Rules for this event (ETHGlobal Agentic Markets)

- 2 to 4 minutes, 720p or better.
- Real human voice. No text-to-speech, no music, no speed-up, no phone recording of a screen.
- Uploaded on ethglobal.com, not as a link.

## What the ENS team said they want (ENSv2 workshop, 4 Dec)

Source: the recording at https://youtube.com/live/r5LvGGjNU3w, read from its auto-generated on-screen captions, so the wording is approximate. No judging criteria were stated.

- **Prem (25:55 to 28:50): an ENS name that just says "I am an agent" is not enough.** His question was why anyone would want to use it. He wants an agent that does something people want, uses several standards together, and maps to names in its own custom registry.
  - How we use this: Shopper does real work (it tests sellers as a paying customer), other teams paid for it, and every result is a name in our own registry. Say this plainly in the ENS scene.
- **Kevin, ENS Labs (26:50 to 27:46): the permission system guarantees who can change a name, nothing more.** It does not stop an agent spending money or misbehaving. He has seen projects assume it does.
  - How we use this: our name only tells a buyer what our test found. It does not make a seller safe. Keep saying "test result". Never say "guarantee", "safe seller" or "verified seller".
- Slides in the agent half listed the records ENS expects on an agent's name: description, `agent-context`, `agent-endpoint[...]` (ENSIP-26). `x402shopper.eth` now carries these.

## Script (about 3 minutes)

| Time | On screen | Say |
|---|---|---|
| 0:00 to 0:20 | Board headline | "When an AI agent pays for something and the answer gets lost, it retries. If the seller treats that as a new order, the agent pays twice. Shopper finds out which sellers do that." |
| 0:20 to 0:50 | The two receipts | "Same request, same lost answer. A standard x402 client pays twice. With our guard it asks Hedera first: the first payment already settled, so it does not pay again." |
| 0:50 to 1:30 | Seller cards, then the "Every test we ran" table | "We did not test our own code. We bought from other teams' agents at this hackathon, with their consent. Most charged twice on the first try. Several fixed it, some within minutes, and passed a re-test. Every payment is a link you can check on Hedera." |
| 1:30 to 2:10 | `x402shopper.eth` records, then `npm run ens -- buy` on a revoked name and on a valid one | "Shopper has its own ENS name, in its own ENSv2 registry. The name says what the agent does and where to reach it. Each tested seller is a subname that carries the test result and expires after a day. Before paying, a buyer reads it. This one is revoked: the buyer refuses and signs nothing. This one is current: it pays. The name is a test result, not a promise about the seller." |
| 2:10 to 2:35 | Income tile and the history table | "Teams pay one HBAR for a test through x402. These paid tests came from outside accounts. One was an arranged swap, and the board labels it that way." |
| 2:35 to 3:00 | GitHub repo, the fix page | "It is open source and testnet only, with a one-page fix any seller can copy." |

## Before recording

- Re-run the tests on the live sellers so their names show "Active" (they expire after 24 hours).
- Replace "most" and "several" in scene 3 with the exact counts from the board.
- Do not say "first", "only" or "guarantee".
- For Rhizo: say the seller cannot store answers, so it charges again by design. Do not call it broken.
- Close the Hedera Portal tab and any tab that shows a key before recording.
- Record once, in one sitting, in your own voice. Upload early.
