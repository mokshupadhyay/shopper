// Shopper's own paid endpoint has to pass the test it runs on other sellers: a request that repeats an
// Idempotency-Key gets the result of the first paid run back and is not asked to pay again.
// A repeat is looked for in two places. First in this process, which also covers a retry that arrives while the
// first run is still going. Then on the HCS topic, where every paid result is logged with a hash of its key, so a
// restart or another instance of the service still finds it. The logged result is public, so giving it back again
// gives nothing away.
import { createHash } from "node:crypto";

/** What goes on the public log in place of the key itself. */
export const keyHash = (key: string): string => createHash("sha256").update(key).digest("hex").slice(0, 32);

/**
 * The Idempotency-Key a client sent, or null when it sent none. A key is not tied to a payer (nobody has paid yet
 * when it is first seen), so a short or guessable one could hand a customer somebody else's result: it is refused.
 */
export function checkKey(raw: string | undefined): string | null {
  if (raw === undefined || raw === "") return null;
  if (!/^[\x21-\x7e]{16,200}$/.test(raw)) throw new Error("Idempotency-Key must be 16 to 200 visible characters with no spaces; use a random value such as a UUID");
  return raw;
}

export class KeyReused extends Error {
  constructor() { super("this Idempotency-Key (or payment id) was already used for a different seller url; use a new one for a new test"); }
}

// The x402 payment-identifier extension: the client puts an id inside the payment itself, in place of a header.
export const PAYMENT_IDENTIFIER = "payment-identifier";
/** What a route that honours the extension declares in its 402. The schema is the one the extension publishes. */
export const paymentIdentifierDeclaration = {
  info: { required: false },
  schema: { $schema: "https://json-schema.org/draft/2020-12/schema", type: "object", properties: { required: { type: "boolean" }, id: { type: "string", minLength: 16, maxLength: 128, pattern: "^[a-zA-Z0-9_-]+$" } }, required: ["required"] },
};

/**
 * The id a client put inside its payment (the PAYMENT-SIGNATURE header, base64 JSON), or null when it sent none.
 * Throws on an id the extension does not allow, so the request is refused before anything is charged.
 */
export function paymentIdOf(payment: string | undefined): string | null {
  if (!payment) return null;
  let id: unknown;
  try {
    const ext = (JSON.parse(Buffer.from(payment, "base64").toString("utf8")) as { extensions?: Record<string, { info?: { id?: unknown } } | null> } | null)?.extensions?.[PAYMENT_IDENTIFIER];
    id = ext?.info?.id;
  } catch { return null; } // not a readable payment: the payment check refuses it, this is not the place
  if (id === undefined || id === null) return null;
  if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{16,128}$/.test(id)) throw new Error("the payment-identifier id must be 16 to 128 letters, digits, - or _");
  return id;
}

/** What makes two requests "the same request": the Idempotency-Key header, or else the id inside the payment. */
export const requestKeyOf = (header: string | undefined, payment: string | undefined): string | null => checkKey(header) ?? paymentIdOf(payment);

export interface PaidRun<T> { url: string; body: T }

export interface Replay<T> {
  /**
   * The result of the first paid run with this key, or null when there is none and the request goes on to payment.
   * Throws KeyReused when the key belongs to another url, and whatever `lookup` throws when the log cannot be read:
   * the caller must then refuse, not charge.
   */
  find(key: string, url: string): Promise<T | null>;
  /**
   * Marks a paid run as started and returns the function to call with its result (null when it failed, which frees
   * the key). Returns null when a run with this key is already known here: the caller must not run or charge again.
   */
  begin(key: string, url: string): ((body: T | null) => void) | null;
}

export function replayStore<T>(lookup: (hash: string) => Promise<PaidRun<T> | null>, max = 500): Replay<T> {
  const runs = new Map<string, { url: string; result: Promise<T | null> }>();
  return {
    async find(key, url) {
      const hash = keyHash(key), here = runs.get(hash);
      const body = here ? await here.result : null;
      const run = here && body !== null ? { url: here.url, body } : await lookup(hash);
      if (!run) return null;
      if (run.url !== url) throw new KeyReused();
      return run.body;
    },
    begin(key, url) {
      const hash = keyHash(key);
      if (runs.has(hash)) return null;
      let settle!: (body: T | null) => void;
      runs.set(hash, { url, result: new Promise<T | null>((r) => { settle = r; }) });
      // Oldest first out. A forgotten key is still found on the log.
      if (runs.size > max) runs.delete(runs.keys().next().value as string);
      return (body) => { if (body === null) runs.delete(hash); settle(body); };
    },
  };
}

/**
 * Looks on the HCS topic for a paid test logged with this key hash since `sinceMs`. Throws when the log cannot be
 * read in full, so "not found" always means it is not there.
 */
export async function findLogged(mirrorUrl: string, topicId: string, hash: string, sinceMs: number, fetchImpl: typeof fetch = fetch): Promise<PaidRun<Record<string, unknown>> | null> {
  let next: string | null = `/api/v1/topics/${topicId}/messages?limit=100&order=desc&timestamp=gte:${Math.floor(sinceMs / 1000)}`;
  for (let page = 0; next; page++) {
    if (page >= 10) throw new Error("too many log entries to search");
    const r = await fetchImpl(mirrorUrl + next, { signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(`mirror node answered ${r.status}`);
    const j = (await r.json()) as { messages?: { message: string; sequence_number: number }[]; links?: { next?: string | null } };
    for (const m of j.messages ?? []) {
      let t: Record<string, unknown>;
      try { t = JSON.parse(Buffer.from(m.message, "base64").toString("utf8")) as Record<string, unknown>; } catch { continue; } // not ours
      if (t && t.kind === "seller_test" && t.idem === hash && typeof t.seller === "string") return { url: t.seller, body: { ...t, hcs: { topicId, sequence: String(m.sequence_number) } } };
    }
    next = j.links?.next ?? null;
  }
  return null;
}
