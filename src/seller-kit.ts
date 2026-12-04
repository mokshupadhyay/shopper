// Replays the first paid answer for a repeated Idempotency-Key, so a lost response does not cost the buyer twice.
// Put this BEFORE the payment middleware on a paid route.
// The cache is in memory: one process only, and lost on restart. Several server instances need a shared store.
import { createHash } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

interface Cached { status: number; contentType: string | null; body: string; at: number }

const DEFAULT_TTL_MS = 10 * 60 * 1000; // 10 minutes
const DEFAULT_MAX_ENTRIES = 1000;

export function idempotent(
  opts: { ttlMs?: number; maxEntries?: number; now?: () => number } = {},
): (req: Request, res: Response, next: NextFunction) => void {
  const ttlMs = opts.ttlMs ?? DEFAULT_TTL_MS;
  const maxEntries = opts.maxEntries ?? DEFAULT_MAX_ENTRIES;
  const now = opts.now ?? Date.now;
  const cache = new Map<string, Cached>(); // insertion order is age order

  return function idempotentMiddleware(req: Request, res: Response, next: NextFunction): void {
    const key = req.header("idempotency-key");
    if (!key) return void next(); // nothing to remember: behave as if this middleware were absent

    const url = new URL(req.originalUrl ?? req.url ?? "/", "http://placeholder");
    const cacheKey = `${req.method.toUpperCase()} ${url.pathname}${url.search} ${key}`;

    const hit = cache.get(cacheKey);
    if (hit && now() - hit.at <= ttlMs) {
      res.status(hit.status);
      if (hit.contentType !== null) res.set("content-type", hit.contentType);
      res.set("Idempotent-Replay", "true");
      res.send(hit.body);
      return; // the route must not run again, so no second charge
    }
    if (hit) cache.delete(cacheKey); // too old to trust

    // Remember what the route sends, but store it only once the response has really gone out as a 2xx.
    // A payment middleware settles after the route answers and turns the response into a 402 if settlement
    // fails; storing at send time would hand that buyer the content for free on the next retry.
    let sent: string | undefined;
    const originalSend = res.send.bind(res);
    res.send = ((body?: unknown) => {
      sent =
        typeof body === "string" ? body
        : body === undefined || body === null ? ""
        : Buffer.isBuffer(body) ? body.toString("utf8")
        : String(body);
      return originalSend(body);
    }) as Response["send"];

    res.once("finish", () => {
      const status = res.statusCode;
      if (sent === undefined || status < 200 || status >= 300) return; // a 402 or an error proves no delivery happened
      cache.delete(cacheKey); // refresh insertion order
      cache.set(cacheKey, { status, contentType: res.get("content-type") ?? null, body: sent, at: now() });
      while (cache.size > maxEntries) {
        const oldest = cache.keys().next().value as string | undefined;
        if (oldest === undefined) break;
        cache.delete(oldest); // full: drop the oldest entry
      }
    });

    next();
  };
}

/**
 * For sellers that must not keep answers (private prompts, personal data): remembers only that a request was
 * paid for, never what was sent or returned. A retry with the same Idempotency-Key and the same request skips
 * the payment step and runs the route again, so the buyer gets a fresh answer without a second charge.
 *
 *   app.post("/v1/chat", express.json(), paidOnce(paymentMiddleware(...)), handler)
 *
 * What is stored, in memory: a SHA-256 of (method, path, key, body) and a counter. No request or response content.
 * The cost is the seller's: one free re-run per paid request (maxReplays), only within ttlMs.
 */
export function paidOnce(
  payment: (req: Request, res: Response, next: NextFunction) => unknown,
  opts: { ttlMs?: number; maxEntries?: number; maxReplays?: number; now?: () => number } = {},
): (req: Request, res: Response, next: NextFunction) => void {
  const ttlMs = opts.ttlMs ?? DEFAULT_TTL_MS;
  const maxEntries = opts.maxEntries ?? DEFAULT_MAX_ENTRIES;
  const maxReplays = opts.maxReplays ?? 1;
  const now = opts.now ?? Date.now;
  const paid = new Map<string, { at: number; replays: number }>(); // insertion order is age order

  return function paidOnceMiddleware(req: Request, res: Response, next: NextFunction): void {
    const key = req.header("idempotency-key");
    if (!key) return void payment(req, res, next);

    // The body is part of the fingerprint, so a paid key cannot be reused to get a different request for free.
    const body = (req as { body?: unknown }).body;
    const bodyText = body === undefined || body === null ? "" : typeof body === "string" ? body : Buffer.isBuffer(body) ? body.toString("base64") : JSON.stringify(body);
    const print = createHash("sha256").update([req.method.toUpperCase(), req.originalUrl ?? req.url ?? "/", key, bodyText].join("\n")).digest("hex");

    const hit = paid.get(print);
    if (hit && now() - hit.at <= ttlMs && hit.replays < maxReplays) {
      hit.replays += 1;
      res.set("Idempotent-Replay", "true");
      return void next(); // already paid for: run the route again, skip the payment step
    }

    // Not paid yet (or the free re-run is used up): take payment as usual, and remember it only if it went through.
    res.once("finish", () => {
      if (res.statusCode < 200 || res.statusCode >= 300) return;
      paid.delete(print);
      paid.set(print, { at: now(), replays: 0 });
      while (paid.size > maxEntries) {
        const oldest = paid.keys().next().value as string | undefined;
        if (oldest === undefined) break;
        paid.delete(oldest);
      }
    });
    payment(req, res, next);
  };
}
