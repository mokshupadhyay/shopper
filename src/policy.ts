// The buyer's rule: should I pay this seller now, given its latest test result?
// Pure: no network, no files, no dependencies. A bad or missing record never allows a payment.
import type { RetrySafe } from "./probe.js";

export type SellerRecord = {
  retrySafe: RetrySafe;
  delivered: boolean;
  testedAt: string;
  expiresAt?: string;
  revoked?: boolean;
};

export type Decision = {
  allow: boolean;
  reason:
    | "ok"
    | "no-record"
    | "revoked"
    | "expired"
    | "not-delivered"
    | "not-retry-safe"
    | "unknown-retry-safety"
    | "bad-record";
};

const DEFAULT_MAX_AGE_MS = 24 * 60 * 60 * 1000; // a test result older than a day is not a promise

function timeOf(s: unknown): number | null {
  if (typeof s !== "string") return null;
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? ms : null;
}

export function decide(
  record: SellerRecord | null,
  now: Date,
  opts: { maxAgeMs?: number; allowUnknown?: boolean } = {},
): Decision {
  if (record === null) return { allow: false, reason: "no-record" };

  const testedMs = timeOf(record.testedAt);
  const expiresMs = record.expiresAt === undefined ? null : timeOf(record.expiresAt);
  if (testedMs === null || (record.expiresAt !== undefined && expiresMs === null)) {
    return { allow: false, reason: "bad-record" };
  }

  const nowMs = now.getTime();
  if (record.revoked === true) return { allow: false, reason: "revoked" };

  if (expiresMs !== null) {
    if (nowMs >= expiresMs) return { allow: false, reason: "expired" };
  } else {
    const maxAgeMs = opts.maxAgeMs ?? DEFAULT_MAX_AGE_MS;
    if (nowMs - testedMs > maxAgeMs) return { allow: false, reason: "expired" };
  }

  if (record.delivered === false) return { allow: false, reason: "not-delivered" };
  if (record.retrySafe === "no") return { allow: false, reason: "not-retry-safe" };
  if (record.retrySafe !== "yes" && opts.allowUnknown !== true) {
    return { allow: false, reason: "unknown-retry-safety" };
  }

  return { allow: true, reason: "ok" };
}
