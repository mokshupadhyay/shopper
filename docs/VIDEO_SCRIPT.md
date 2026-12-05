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

## Where the video stands (6 Dec 2026)

- The script below is ready. **No video is recorded yet.** Only Moksh can record it: his own voice, no text-to-speech.
- Draft v2 (6 Dec) fixes three things in the 4 Dec draft: the Hedera and Bloxchain scenes had too many words for their time (about 200 words a minute; people follow about 140), each sponsor's proof now comes with the sponsor named out loud so a reviewer who skips around finds it, and the ENS names are now published before recording so they show Active on camera.

## What changed on the board (6 Dec, for recording)

- A sticky bar at the top jumps to each section. Use it instead of scrolling while recording.
- New panel "Charged twice, then passed a re-test": the first section on the board, right under the headline numbers, above "What one retry costs". It shows the gap between the failed and the passing run, with links to both. It is computed from the log, so read the gaps off the screen, do not use numbers from this file. Use it in the 0:55 scene: scroll up to it, say "[N] fixed it and passed a re-test", then jump to "Sellers tested" for the cards.
- "Try it yourself": the service runs one demo at a time. Click one button, let it finish (about 12 to 25 seconds), and wait about a minute before the other. If you see "a demo test is already running", wait and click again. Checked live on 6 Dec after the merge: the charges-twice button settled 2 payments for one order and the retry-safe button settled 1. Each press adds one fixture line to the log (#58 and #59 that day); fixtures are not counted in the board numbers.
- The "Shopper's own name" names table is read live from Sepolia through `GET /names` (free). If a note under the table says it fell back to the log, wait a few seconds and reload.

## Script v2 (about 3 minutes 35; the limit is 4)

Speak at a calm pace: about 140 words a minute. Numbers in [brackets] are read off the board while recording, not from this file.

| Time | On screen | Say |
|---|---|---|
| 0:00 to 0:20 | Board headline | "An AI agent pays for something, the answer gets lost, and it retries. If the seller treats the retry as a new order, the agent pays twice. Shopper tests which sellers do that, with real testnet payments." |
| 0:20 to 0:55 | The two receipts, then click "Try it yourself" and let it run | "Same request, same lost answer. A standard x402 client pays again. Our guard asks Hedera first. The first payment already settled, so it does not pay twice. This button runs it live, no wallet needed." (Keep talking while it loads: "here it asks Hedera, and here is the result.") |
| 0:55 to 1:30 | Seller cards, then the "Every test we ran" table | "We did not test our own code. With their consent, we bought from other teams' agents at this hackathon. [N] sellers tested. [N] charged twice on the first try. [N] fixed it and passed a re-test. Every payment is a link you can check on Hedera." |
| 1:30 to 2:05 | The "Shopper's own name" panel (`x402shopper.eth`), then the terminal: `npm run ens -- buy` on the charges-twice fixture, then on the retry-safe fixture | "For ENS: Shopper has its own name, in its own ENSv2 registry, with records that say what the agent does and where to reach it. Each tested seller is a subname that carries the test result, and it expires, so a buyer never reads an old result. Before paying, a buyer reads the name. This seller charged twice, so its name says retry-safe no: the buyer refuses and signs nothing. This one is retry-safe: it pays. The name is a test result, not a promise about the seller." |
| 2:05 to 2:40 | Income tile, then "The agent's books". Click one earned line and one paid line so HashScan opens | "For Hedera: this agent has its own account. Other teams pay one HBAR through x402 for a test. [N] paid tests came from outside accounts, and [N] of them were arranged with the other team: the board labels those. The books are worked out from the account on Hedera, not from our own log: earned, paid to the sellers it tested, network fees, and what is left. That is testnet money. Here is one payment in, and one out." |
| 2:40 to 3:15 | "The same rule, enforced on-chain" section, then the allowed transaction and the "charged twice" refusal on Etherscan | "For Particle CS: the same buyer rule runs on-chain, in a governed Bloxchain Account on Sepolia. This seller passed its test, so the payment goes through. This one charged twice, so our gated token refuses it. The Account also refuses a token that is not on its list, and refuses the buyer key when it tries to change the rules. Bloxchain cannot run on Hedera yet, so this part pays stand-in addresses with a test token." |
| 3:15 to 3:35 | GitHub repo, then the board link on screen | "It is open source and testnet only. The live board is open to anyone, with no wallet. Thanks for watching." |

Why another agent would pay (say it once, in the Hedera scene if there is time): for 1 HBAR it finds out whether a seller will charge it twice, before it depends on that seller.

## What each sponsor must see

| Sponsor | Proof in the video | Time |
|---|---|---|
| Hedera | The agent's own account earning and spending; HashScan open on one payment in and one out | 2:05 to 2:40 |
| ENS | The name's purpose is clear (a buyer reads it before paying); one refusal and one payment; the live board link | 1:30 to 2:05, 3:15 to 3:35 |
| Particle CS | One allowed and one refused action, enforced on-chain, with the Account and the gated token named | 2:40 to 3:15 |

## Order of the day (replaces the 16:30 re-publish in `PLAN.md`)

**Done on Sun 6 Dec 2026, 00:51 to 00:58 IST** (Moksh asked to record early): the latest result of each of the 8 sellers that have a name, and of our two fixtures, was re-published with a 72 hour expiry, so all 10 names are Active until Tue 9 Dec, about 00:51 to 00:58 IST (19:21 to 19:28 UTC on 8 Dec). No third-party test was run. Rhizo has no name (its latest result is "no"). The table below is the original plan, kept for the steps that are still open.

The names must show Active on camera, so publish first and record after.

| When (IST) | Who | What |
|---|---|---|
| About 10:00 | Claude | Re-publish each seller's latest result with a 72 hour expiry (no new third-party tests). Publish fixture #45 so "it pays" works. Read the board numbers to you. |
| About 10:30 | Moksh | Set up the screen (below). Rehearse once with a timer. |
| About 11:00 | Moksh | Record. Two or three takes at most. |
| About 12:00 | Claude | Take the 5 screenshots. |
| By 14:00 | Moksh | Upload the video on ethglobal.com, fill the form. |
| By 17:00 | Moksh | Press Submit. |

State openly in the README and `SUBMISSION.md` that judging used a 72 hour expiry instead of the default 24 hours.

## Recording kit

Screen and sound:
- Mac: press Cmd+Shift+5, choose "Record Entire Screen", and set Microphone to your mic. Quiet room, no music, no speed-up. Quality 720p or better (a full screen is fine).
- Turn on Do Not Disturb. Hide the bookmarks bar. Browser zoom 125 percent so text reads at 720p. Terminal font 18 or larger.
- Close the Hedera Portal tab and every tab that shows a key or a seed.
- Cutting and switching tabs are allowed. Do not speed anything up.

Tabs, in the order you use them (open them before you press record):
1. Board: https://shopper-board-pink.vercel.app (top)
2. Same board, scrolled to "Shopper's own name"
3. Terminal in the `shopper` folder
4. Same board, scrolled to "The agent's books"
5. One HashScan payment in and one out (links from the books table)
6. Same board, "The same rule, enforced on-chain", and the two Etherscan transactions (allowed and "charged twice")
7. GitHub repo: github.com/mokshupadhyay/shopper

Terminal commands, in order:
1. `npm run ens -- buy https://shopper-service-xi.vercel.app/fixture/charges-again/quote` (prints `retry-safe no`, then `REFUSED  no payment signed (not-retry-safe)`)
2. `npm run ens -- buy https://shopper-service-xi.vercel.app/fixture/retry-safe/quote` (prints `retry-safe yes`, then `PAID  HTTP 200, payment 0.0.11727236@...`). Each takes about 4 seconds. The second pays 0.01 HBAR between our own accounts.

Rehearsal: read the script once with a timer. Aim for 3:20 to 3:40. If you pass 3:50, cut the sentence about the books ("worked out from the account...") before you cut a scene.

## Rules to keep

- Do not say "first", "only" or "guarantee". Say "test result", never "safe seller".
- Say "arranged" for the swaps and "testnet money" for the left-over figure. Do not call it profit.
- For Rhizo: the seller cannot store answers, so it charges again by design. Do not call it broken.
- Replace every [N] with the number on the board at the moment you record.
- Upload early. If the upload fails, try another network (a project in the Discord reported image uploads failing and was told to try a different network).
- If we ever pick finalist judging, be ready to show the same flow live in 4 minutes.
