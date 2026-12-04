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

## Run
```bash
npm i
npm test
```

## AI use
Written with Claude Code (Anthropic) as a coding assistant, directed and reviewed by the team.
