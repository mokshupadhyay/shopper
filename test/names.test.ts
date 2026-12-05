import { describe, expect, it } from "vitest";
import { MAX_NAMES, nameView, parseLabels } from "../src/names.js";

describe("parseLabels", () => {
  it("reads a comma list, lowercases it and drops duplicates but keeps the order", () => expect(parseLabels("b-one, A-two,b-one")).toEqual(["b-one", "a-two"]));
  it.each([undefined, "", "  ", ",,", 7])("rejects %s", (v) => expect(() => parseLabels(v)).toThrow("labels is required"));
  it.each(["has space", "dots.in.it", "-leading", "trailing-", "UPPER_score", "emoji🙂", "a".repeat(64), "a/b"])("rejects the label %s", (l) => expect(() => parseLabels(`ok,${l}`)).toThrow("not a valid name label"));
  it("accepts a label of 63 characters and a single character", () => expect(parseLabels(`${"a".repeat(63)},z`)).toHaveLength(2));
  it("rejects too many names at once", () => expect(() => parseLabels(Array.from({ length: MAX_NAMES + 1 }, (_, i) => `n${i}`).join(","))).toThrow("at most"));
});

describe("nameView: what the buyer would read right now", () => {
  const now = new Date("2026-12-06T12:00:00Z");
  const rec = (over: object = {}) => ({ retrySafe: "yes" as const, delivered: true, testedAt: "2026-12-06T10:00:00Z", expiresAt: "2026-12-07T10:00:00Z", ...over });
  it("an unexpired retry-safe name is active and the buyer pays", () => {
    const v = nameView("seller-x", "x402shopper.eth", rec(), now);
    expect(v).toMatchObject({ name: "seller-x.x402shopper.eth", state: "active", retrySafe: "yes", decision: { allow: true, reason: "ok" } });
  });
  it("a name past its expiry is expired and the buyer refuses", () => {
    expect(nameView("s", "p.eth", rec({ expiresAt: "2026-12-06T11:59:59Z" }), now)).toMatchObject({ state: "expired", decision: { allow: false, reason: "expired" } });
  });
  it("a revoked name is revoked and the buyer refuses, even if its dates are fine", () => {
    expect(nameView("s", "p.eth", rec({ revoked: true }), now)).toMatchObject({ state: "revoked", decision: { allow: false, reason: "revoked" } });
  });
  it("a name that was never registered is none and the buyer refuses", () => {
    expect(nameView("s", "p.eth", null, now)).toMatchObject({ state: "none", retrySafe: null, testedAt: null, expiresAt: null, decision: { allow: false, reason: "no-record" } });
  });
  it("an active name for a seller that charged twice is still refused: the name alone is not enough", () => {
    expect(nameView("s", "p.eth", rec({ retrySafe: "no" }), now)).toMatchObject({ state: "active", decision: { allow: false, reason: "not-retry-safe" } });
  });
  it("uses the buyer's own rule for an unknown result", () => {
    expect(nameView("s", "p.eth", rec({ retrySafe: "unknown" }), now).decision).toEqual({ allow: false, reason: "unknown-retry-safety" });
  });
});
