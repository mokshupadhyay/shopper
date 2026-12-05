# Plan for the last day (written Sat 5 Dec 2026, 21:30 IST)

Deadline: Sun 6 Dec 2026, 22:30 IST (12:00 pm ET). Our target: submitted by 17:00 IST.

## What we enter

One project, three partner prizes, judging option "Partner Prizes Only" (no live call).

| Prize | State on Sat evening | Still to do |
|---|---|---|
| Hedera: Most Profitable Agent | Built and live. | Video must show the agent earning and spending. |
| ENS: Best Integration of AI Agents with ENSv2 | Built and live. | Seller names expire after 24 hours: re-run the tests before recording and before submitting. |
| Particle CS: Best Governed Agentic App with Bloxchain Protocol | Built on its own branch (`bloxchain-guard`). | Board panel, README section, `FEEDBACK.md`, video scene, feedback form. |

## Why Particle CS and not Tachi for the third prize

Both have the same prize money. Checked on Sat 5 Dec:

- Tachi's signet RPC refuses calls without an API key that their team approves by hand. In the ETHGlobal Discord channel for Tachi, hackers' requests for a key and for test funds have had no answer from the Tachi team since 2 Dec, and one hacker who got faucet funds still could not deploy.
- Particle CS (Bloxchain Protocol) runs on Ethereum Sepolia, where this project already has a funded wallet for its ENS names. Their team answers in the channel.
- Their requirement, "an allowed and a rejected action enforced on-chain", is what Shopper's buyer rule (`src/policy.ts`) already does off-chain.

## What we build for Particle CS

Shopper's buyer rule as an on-chain rule: one governed Account on Sepolia, one gated test token, and four separate keys.

| Part | What it does |
|---|---|
| Governed Account (Bloxchain `BasicAccount`) | Holds the test money. Only lets a `transfer` through for a token on its whitelist, and only when the buyer key signed it and the broadcaster key sent it. Only the owner key can change those rules. |
| Gated token `ShopperGateUSD` (our contract, `contracts/`) | Pays only to addresses Shopper has cleared (with an expiry). Shopper clears a seller when the retry test passes and withdraws it when the test fails. |
| Owner / broadcaster / recovery / buyer keys | Four throwaway Sepolia keys. The buyer key can sign a governed transfer and nothing else. |

Why two layers: Bloxchain's whitelist is by (token, function), so it cannot say who may be paid. The token holds the "who" rule (cleared sellers), the Account holds the "which token, which key, who edits the rules" rule.

Demo (`npm run blox -- demo`): one payment to a seller that passed goes through; a payment to a seller that charged twice is refused by the token; a payment in a token the Account does not allow is refused by the Account; the buyer key trying to change the rules is refused.

Stated limit: Bloxchain cannot run on Hedera today (its team said the Account needs more gas than Hedera allows in one transaction). So the on-chain guard pays stand-in Sepolia addresses for our two fixture sellers, with a test token that has no value. Real sellers are still tested and paid on Hedera.

Their checklist:

- [x] Latest public `@bloxchain/contracts` (2.0.0) and `@bloxchain/sdk` (2.0.2), official deployment addresses.
- [x] At least one governed Account on a supported network (Sepolia).
- [ ] Repo shows setup, architecture and explorer links to the transactions.
- [ ] The video shows an allowed and a rejected action.
- [ ] `FEEDBACK.md` at the root of the repo.
- [ ] Their feedback form is sent with the repo URL and the link to `FEEDBACK.md`, and the submission text says so.

## Timeline (IST)

| When | Work |
|---|---|
| Sat night | Build the Account, the allowed and the refused payment on Sepolia. Then the board panel, tests, README, `FEEDBACK.md`, submission text, video scene. Go/no-go: if the Account is not working after about three hours, drop the third prize and submit with two. |
| Sun morning | Re-run the seller tests so the ENS names show Active. Record the video (4:00 at most). |
| Sun by 15:00 | Upload the video, paste the text from `docs/SUBMISSION.md`, send the Particle CS feedback form, pick the three prizes, press Submit. |
| Sun about 10:00 | Done early, 6 Dec 00:51 to 00:58 IST (see `docs/VIDEO_SCRIPT.md`). Superseded 6 Dec: re-publish each seller's latest result with a 72 hour expiry BEFORE recording, so the names show Active on camera and stay Active while judges look. Order for the day: `docs/VIDEO_SCRIPT.md`, "Sunday order". |
| Sun 17:00 | Target: submitted. |

## If something goes wrong

- The third prize work lives on its own branch until it works. Dropping it leaves the board and the service as they are.
- If the video runs over 4:00, cut the fix-page scene first.
- If an ENS name update fails, finish it with `npm run ens -- publish 0.0.11727237 <seq>`.
- Clearances on the gated token last 24 hours. Re-run `npm run blox -- clear 0.0.11727237 <seq>` before recording.
