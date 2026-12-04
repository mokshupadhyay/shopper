import { describe, expect, it } from "vitest";
import { decide } from "../src/policy.js";
import type { Decision, SellerRecord } from "../src/policy.js";

const now = new Date("2026-12-04T12:00:00.000Z");

// A fresh, healthy record: tested an hour ago, delivered, retry-safe.
const base: SellerRecord = {
  retrySafe: "yes",
  delivered: true,
  testedAt: "2026-12-04T11:00:00.000Z",
};

const rec = (over: Partial<SellerRecord> = {}): SellerRecord => ({ ...base, ...over });

const deny = (reason: Decision["reason"]): Decision => ({ allow: false, reason });

describe("decide: every reason", () => {
  it("no record", () => expect(decide(null, now)).toEqual(deny("no-record")));

  it("bad-record: testedAt is not a date", () => {
    expect(decide(rec({ testedAt: "not a date" }), now)).toEqual(deny("bad-record"));
  });

  it("bad-record: expiresAt is present but not a date", () => {
    expect(decide(rec({ expiresAt: "soon" }), now)).toEqual(deny("bad-record"));
  });

  it("revoked", () => expect(decide(rec({ revoked: true }), now)).toEqual(deny("revoked")));

  it("expired by expiresAt", () => {
    expect(decide(rec({ expiresAt: "2026-12-04T11:30:00.000Z" }), now)).toEqual(deny("expired"));
  });

  it("expired by age", () => {
    expect(decide(rec({ testedAt: "2026-12-03T11:00:00.000Z" }), now)).toEqual(deny("expired"));
  });

  it("not-delivered", () => expect(decide(rec({ delivered: false }), now)).toEqual(deny("not-delivered")));

  it("not-retry-safe", () => expect(decide(rec({ retrySafe: "no" }), now)).toEqual(deny("not-retry-safe")));

  it("unknown-retry-safety", () => {
    expect(decide(rec({ retrySafe: "unknown" }), now)).toEqual(deny("unknown-retry-safety"));
  });

  it("ok", () => expect(decide(rec(), now)).toEqual({ allow: true, reason: "ok" }));
});

describe("decide: rule order", () => {
  it("a revoked AND expired record reports revoked", () => {
    const r = rec({ revoked: true, expiresAt: "2026-12-01T00:00:00.000Z", delivered: false, retrySafe: "no" });
    expect(decide(r, now).reason).toBe("revoked");
  });

  it("a bad date beats revoked", () => {
    expect(decide(rec({ testedAt: "nope", revoked: true }), now).reason).toBe("bad-record");
  });

  it("an invalid testedAt beats a valid future expiresAt", () => {
    expect(decide(rec({ testedAt: "", expiresAt: "2026-12-31T00:00:00.000Z" }), now).reason).toBe("bad-record");
  });

  it("expired beats not-delivered and not-retry-safe", () => {
    const r = rec({ expiresAt: "2026-12-04T11:59:59.999Z", delivered: false, retrySafe: "no" });
    expect(decide(r, now).reason).toBe("expired");
  });

  it("not-delivered beats not-retry-safe", () => {
    expect(decide(rec({ delivered: false, retrySafe: "no" }), now).reason).toBe("not-delivered");
  });

  it("not-retry-safe beats unknown-retry-safety", () => {
    expect(decide(rec({ retrySafe: "no" }), now, { allowUnknown: true }).reason).toBe("not-retry-safe");
  });
});

describe("decide: expiry boundaries", () => {
  it("exactly now === expiresAt is expired", () => {
    expect(decide(rec({ expiresAt: "2026-12-04T12:00:00.000Z" }), now)).toEqual(deny("expired"));
  });

  it("one millisecond before expiresAt is still allowed", () => {
    expect(decide(rec({ expiresAt: "2026-12-04T12:00:00.001Z" }), now)).toEqual({ allow: true, reason: "ok" });
  });

  it("the default max age is 24 hours: one millisecond older is expired", () => {
    expect(decide(rec({ testedAt: "2026-12-03T11:59:59.999Z" }), now)).toEqual(deny("expired"));
  });

  it("exactly 24 hours old is still allowed", () => {
    expect(decide(rec({ testedAt: "2026-12-03T12:00:00.000Z" }), now)).toEqual({ allow: true, reason: "ok" });
  });

  it("a custom maxAgeMs is honoured", () => {
    const twoHoursOld = rec({ testedAt: "2026-12-04T10:00:00.000Z" });
    expect(decide(twoHoursOld, now, { maxAgeMs: 60 * 60 * 1000 })).toEqual(deny("expired"));
    expect(decide(twoHoursOld, now, { maxAgeMs: 3 * 60 * 60 * 1000 })).toEqual({ allow: true, reason: "ok" });
  });

  it("a custom maxAgeMs does not override expiresAt", () => {
    const r = rec({ expiresAt: "2026-12-04T11:30:00.000Z" });
    expect(decide(r, now, { maxAgeMs: 365 * 24 * 60 * 60 * 1000 })).toEqual(deny("expired"));
  });
});

describe("decide: unknown retry safety", () => {
  it("is refused by default", () => {
    expect(decide(rec({ retrySafe: "unknown" }), now)).toEqual(deny("unknown-retry-safety"));
  });

  it("is allowed when the buyer opts in", () => {
    expect(decide(rec({ retrySafe: "unknown" }), now, { allowUnknown: true })).toEqual({ allow: true, reason: "ok" });
  });

  it("does not rescue a delivered:false record", () => {
    const r = rec({ retrySafe: "unknown", delivered: false });
    expect(decide(r, now, { allowUnknown: true }).reason).toBe("not-delivered");
  });
});

describe("decide: never throws", () => {
  it("tolerates junk values at runtime", () => {
    const junk = { ...base, retrySafe: "maybe", testedAt: 42 } as unknown as SellerRecord;
    expect(() => decide(junk, now)).not.toThrow();
    expect(decide(junk, now)).toEqual(deny("bad-record"));
  });
});
