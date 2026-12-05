// The reconcile rule: before paying for a request again, ask Hedera what happened to the last payment.
// A Hedera transaction id is single-use and can only reach consensus inside its validity window
// (at most 180 s after its valid-start time). So an old payment is in exactly one of three states.
import { createHash } from "node:crypto";

export type Verdict =
  | { action: "paid"; txId: string; consensusTimestamp: string } // settled: do not pay again
  | { action: "wait"; txId: string; retryAfterMs: number } // may still settle: do not pay yet
  | { action: "pay" }; // failed or expired: a new payment cannot double-charge

export interface MirrorTx { result: string; consensus_timestamp: string }
export type FetchTx = (mirrorId: string) => Promise<MirrorTx[] | null>; // null = mirror node has no record

export const MAX_VALID_MS = 180_000; // Hedera's maximum transaction validity window
export const MIRROR_LAG_MS = 10_000; // margin for the mirror node to index a transaction that just settled

/** "0.0.123@1700000000.000000001" (SDK form) -> "0.0.123-1700000000-000000001" (mirror node form). */
export function toMirrorId(txId: string): string {
  const m = /^(\d+\.\d+\.\d+)@(\d+)\.(\d+)$/.exec(txId);
  if (!m) throw new Error(`not a Hedera transaction id: ${txId}`);
  return `${m[1]}-${m[2]}-${m[3]!.padStart(9, "0")}`;
}

export function validStartMs(txId: string): number {
  const m = /@(\d+)\.(\d+)$/.exec(txId);
  if (!m) throw new Error(`not a Hedera transaction id: ${txId}`);
  return Number(m[1]) * 1000 + Math.floor(Number(m[2]!.padStart(9, "0")) / 1e6);
}

export async function reconcile(txId: string, fetchTx: FetchTx, now = Date.now()): Promise<Verdict> {
  const rows = await fetchTx(toMirrorId(txId));
  const ok = rows?.find((r) => r.result === "SUCCESS");
  if (ok) return { action: "paid", txId, consensusTimestamp: ok.consensus_timestamp };
  // A recorded failure is final: the id is spent and no money moved.
  if (rows && rows.length > 0) return { action: "pay" };
  const deadline = validStartMs(txId) + MAX_VALID_MS + MIRROR_LAG_MS;
  if (now < deadline) return { action: "wait", txId, retryAfterMs: deadline - now };
  return { action: "pay" };
}

/** Checks every earlier payment for the same request. One settled payment is enough to stop. */
export async function reconcileAll(txIds: string[], fetchTx: FetchTx, now = Date.now()): Promise<Verdict> {
  let wait: Verdict | undefined;
  for (const id of txIds) {
    const v = await reconcile(id, fetchTx, now);
    if (v.action === "paid") return v;
    if (v.action === "wait" && (!wait || (wait.action === "wait" && v.retryAfterMs > wait.retryAfterMs))) wait = v;
  }
  return wait ?? { action: "pay" };
}

/** Ledger key: a salted hash, so the local ledger does not store request contents in the clear. */
export function requestKey(salt: string, method: string, url: string, body = ""): string {
  return createHash("sha256").update([salt, method.toUpperCase(), url, body].join("\n")).digest("hex");
}

// Every read has a time limit. Without one, a mirror node that stops answering holds the caller for minutes, and a
// customer's signed payment (valid for about two minutes) can run out while a test waits.
export function mirrorFetcher(baseUrl: string, f: typeof fetch = fetch, timeoutMs = 10_000): FetchTx {
  return async (mirrorId) => {
    const r = await f(`${baseUrl}/api/v1/transactions/${mirrorId}`, { signal: AbortSignal.timeout(timeoutMs) });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`mirror node answered ${r.status}`); // unknown state: caller must not pay
    return ((await r.json()) as { transactions?: MirrorTx[] }).transactions ?? null;
  };
}
