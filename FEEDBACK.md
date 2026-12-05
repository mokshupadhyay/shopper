# Feedback on Bloxchain Protocol (Particle CS prize)

From the Shopper team (ETHGlobal Agentic Markets, December 2026). Written after building one governed Account on Ethereum Sepolia with `@bloxchain/sdk` 2.0.2 and `@bloxchain/contracts` 2.0.0. Everything below is something we hit or saw ourselves. Transaction links for each are in `web/bloxchain.json` and the README.

## What we built on it

Shopper tests whether a paid API (an x402 seller) charges twice when a buyer retries. Its buyer rule says: only pay a seller that passed the test, and only recently. We put that rule on-chain:

- One governed Account (`cloneBlox`) holds a test token. A `BUYER_AGENT` role can sign a governed transfer and nothing else. The broadcaster sends it. Only the owner can change rules.
- The Account's whitelist allows one token (ours). A second token is refused by the Account.
- Our own token contract refuses to pay any address Shopper has not cleared, so a seller that charged twice cannot be paid.

## What worked well

- **`waitForTransactionAndAssertInner`.** The outer transaction can succeed while the work inside it failed. This helper caught that every time and printed the inner status. Without it we would have trusted a green receipt.
- **Official addresses are the same on every network** and the SDK has helpers to resolve and check them (`resolveOfficialNetwork`, `assertNetworkIsOfficial`). One less thing to copy by hand.
- **`cloneBlox` is one transaction** from the owner key. A working Account with three locks (initialize, guards, roles) from one call is a strong start.
- **The TypeScript types** caught our argument mistakes before anything was sent.
- **Clear error names** (`TargetNotWhitelisted`, `SignerNotAuthorized`, `NoPermission`). Once decoded they say what went wrong.

## Where we got stuck

| # | What happened | What we did | Suggestion |
|---|---|---|---|
| 1 | The whitelist is per (token contract, function selector). For `transfer(address,uint256)` it cannot say who may be paid or how much. For a payments agent the recipient is the thing that most needs limiting. | Wrote a gated token that checks the recipient itself. The Account then guards which token, which key and who edits the rules. | A per-selector argument check, or a hook contract the Account calls before it forwards a call. |
| 2 | `require("@bloxchain/sdk")` fails with `ERR_PACKAGE_PATH_NOT_EXPORTED`. The package exports only `.`, `./abi`, `./abi/*` and `./package.json`, with the `import` condition only. | Used ESM. | Say "ESM only" at the top of the SDK README, or add a `require` condition. |
| 3 | The docs in the Bloxchain repo import from `@bloxchain/sdk/typescript` (for example `docs/examples-basic.md`, `docs/best-practices.md`). That subpath is not exported (`ERR_PACKAGE_PATH_NOT_EXPORTED`). | Imported from `@bloxchain/sdk`. | Fix the doc imports or export the subpath. |
| 4 | `GAS_ENVELOPE.guardConfigBatch` is 1,000,000. Our whitelist batch on Sepolia used 970,274 of that and the transaction reverted with no logs (out of gas). The same call simulated fine with 3,000,000. | Gave the broadcaster transaction 3,000,000. | Raise the envelope, or say it is a floor for a single action. |
| 5 | A governed `transfer` sent with 1,500,000 gas reverted (1,454,588 used). It simulated fine with 3,000,000. | Gave it 4,000,000. | Put a number for the transaction that carries a governed transfer in the docs, next to the inner gas limit. |
| 6 | One role batch with five actions (create role, add wallet, three function grants) was mined, but the Account recorded the inner transaction as FAILED with empty revert data (`0x`), even with 10,000,000 gas for the transaction and 6,000,000 inside. The same five actions sent as five one-action batches all worked. We did not find the cause. | One batch per action. | A named error for the failing action, and a note in the docs on whether actions in one batch see each other's changes. |
| 7 | Default simulation mode `strict` throws before sending. That means a refused action never reaches the chain, which is the opposite of what a hackathon demo needs to show. | `simulationMode: "skip"` with explicit gas, then read the failed transaction. | Say in the docs that `skip` is how to put a refusal on-chain on purpose. |
| 8 | In `warn-only` mode two role steps printed `Pre-flight simulation failed ... 0x06427aeb` and then succeeded when sent. The selector is not in the ABIs we decoded with. | Ignored it after checking the inner status. | Decode it in the warning, or note that a node lagging behind the last transaction can cause it. We could not tell which. |
| 9 | The first `cloneBlox` we sent from a freshly funded owner key failed in simulation with `OperationFailed` (`0x0364eed2`) and no detail. The same call worked a few minutes later. We did not find the cause. | Ran it again. | A reason in `OperationFailed`. |
| 10 | The clone transaction used 76,738,279 gas (the SDK's limit for Sepolia is 100,000,000). Some RPC providers cap the gas for one transaction well below that. | Used the public publicnode Sepolia RPC, which accepted it. | Say in "getting started" that a factory call needs a high gas cap. |

## Not tested

We did not use the time-locked path, the recovery role, or Bloxchain on any network other than Sepolia. We did not test a custom role signing a guard-config change beyond the one refusal in the demo. Hedera was out of reach for us because an Account does not fit in one transaction there (your team told us this in the event channel).
