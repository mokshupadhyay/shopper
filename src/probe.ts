// The seller test. Shopper buys from an x402 seller as a real customer and records what happened:
//   1. ask without paying        -> does it quote a price (HTTP 402)?
//   2. pay and call              -> was the payment settled, and was something delivered?
//   3. same request, same key, a FRESH payment offered -> is the buyer charged a second time?
// Step 3 is the retry test. A buyer whose answer was lost will do exactly this.
// "Same key" = the same Idempotency-Key header and, for a seller that declares the payment-identifier extension,
// the same id inside both payments (see buyer.ts).
import { createHash, randomUUID } from "node:crypto";
import { requestInit, type Buyer, type PaidRequest } from "./buyer.js";
import type { FetchTx, MirrorTx } from "./guard.js";
import { toMirrorId } from "./guard.js";

export interface Quote { network: string; asset: string; amount: string; payTo: string; advertisesIdempotency: boolean }

export type RetrySafe = "yes" | "no" | "unknown";

export interface ProbeResult {
  v: 1;
  seller: string; // the URL tested
  method?: string; // only when it was not a GET. The request body is never stored.
  testedAt: string;
  quote: Quote | null;
  delivered: boolean; // paid call returned 2xx with a non-empty body
  latencyMs: number | null;
  bodySha256: string | null;
  payments: string[]; // settled transaction ids, in order
  retrySafe: RetrySafe;
  // "advertised" = the seller's own 402 response declares the payment-identifier extension.
  // Sellers are not required to; "no" + not advertised means "charges every payment", not "broken".
  idempotencyAdvertised: boolean;
  priceChangedOnRetry: boolean;
  notes: string[];
}

/** Reads the x402 v2 PAYMENT-REQUIRED header (base64 JSON). */
export function parseQuote(header: string | null, network?: string): Quote | null {
  if (!header) return null;
  try {
    const pr = JSON.parse(Buffer.from(header, "base64").toString("utf8")) as {
      accepts?: { network: string; asset: string; amount: string; payTo: string }[]; extensions?: Record<string, unknown>;
    };
    // A seller may offer several networks. Report the one this buyer will actually pay on.
    const a = (network && pr.accepts?.find((x) => x.network === network)) || pr.accepts?.[0];
    if (!a) return null;
    return { network: a.network, asset: a.asset, amount: a.amount, payTo: a.payTo, advertisesIdempotency: Object.keys(pr.extensions ?? {}).some((k) => k === "payment-identifier" || /idempot/i.test(k)) };
  } catch { return null; }
}

/** The verdict, separated from the network calls so it can be tested against every case. */
export function classifyRetry(f: { firstSettled: boolean; secondSettled: boolean; secondStatus: number | null }): RetrySafe {
  if (!f.firstSettled) return "unknown"; // nothing was paid, so a retry proves nothing
  if (f.secondSettled) return "no"; // two settled payments for one request
  if (f.secondStatus !== null && f.secondStatus >= 200 && f.secondStatus < 300) return "yes"; // served again, not charged again
  return "unknown"; // not charged, but not served either
}

export interface ProbeDeps { buyer: Buyer; fetchTx: FetchTx; fetch?: typeof fetch; settleWaitMs?: number; pollMs?: number; now?: () => Date; network?: string }

async function settled(txId: string | undefined, fetchTx: FetchTx, waitMs: number, pollMs: number): Promise<boolean> {
  if (!txId) return false;
  const until = Date.now() + waitMs;
  for (;;) {
    let rows: MirrorTx[] | null = null, failed: unknown;
    // One failed read is not an answer: ask again until the wait is over.
    try { rows = await fetchTx(toMirrorId(txId)); } catch (e) { failed = e; }
    if (rows?.some((r) => r.result === "SUCCESS")) return true;
    if (rows && rows.length > 0) return false; // recorded failure
    if (Date.now() >= until) {
      // Still unreadable at the end: "not settled" would be a guess, and that guess can call a seller retry-safe.
      if (failed) throw failed;
      return false;
    }
    await new Promise((r) => setTimeout(r, pollMs));
  }
}

export async function probeSeller(url: string, d: ProbeDeps, request: PaidRequest = {}): Promise<ProbeResult> {
  const f = d.fetch ?? fetch, wait = d.settleWaitMs ?? 20_000, poll = d.pollMs ?? 1500, notes: string[] = [];
  const key = randomUUID(); // one idempotency key for the whole test: both calls are "the same request"
  const init = requestInit(request, key);

  const unpaid = await f(url, init);
  const quote = unpaid.status === 402 ? parseQuote(unpaid.headers.get("payment-required"), d.network) : null;
  if (unpaid.status !== 402) notes.push(`unpaid call answered ${unpaid.status}, not 402`);

  const t0 = Date.now();
  const first = await d.buyer.pay(url, key, request);
  const latencyMs = Date.now() - t0;
  const body = first.res.ok ? await first.res.text() : "";
  const firstSettled = await settled(first.txId, d.fetchTx, wait, poll);
  if (first.txId && !firstSettled) notes.push("first payment was signed but did not settle");

  // The retry. Ask again without paying, to see what the seller quotes now, then let the client pay if asked.
  const requote = await f(url, init);
  const quote2 = requote.status === 402 ? parseQuote(requote.headers.get("payment-required"), d.network) : null;
  // If the seller already answers the repeat without asking for money, that is the retry: do not ask a third time
  // (a seller may allow only one free re-run per paid request).
  const second = requote.ok ? { res: requote, txId: undefined } : await d.buyer.pay(url, key, request);
  const secondSettled = second.txId !== first.txId && (await settled(second.txId, d.fetchTx, wait, poll));

  return {
    v: 1, seller: url, ...(init.method !== "GET" ? { method: init.method } : {}), testedAt: (d.now?.() ?? new Date()).toISOString(), quote,
    delivered: first.res.ok && body.length > 0, latencyMs: first.res.ok ? latencyMs : null,
    bodySha256: body ? createHash("sha256").update(body).digest("hex") : null,
    payments: [firstSettled ? first.txId! : null, secondSettled ? second.txId! : null].filter((x): x is string => !!x),
    retrySafe: classifyRetry({ firstSettled, secondSettled, secondStatus: second.res.status }),
    idempotencyAdvertised: !!quote?.advertisesIdempotency,
    priceChangedOnRetry: !!quote && !!quote2 && quote.amount !== quote2.amount,
    notes,
  };
}
