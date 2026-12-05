import { describe, expect, it } from "vitest";
import { clearanceFor, clearanceRef, describeRevert, explainRefusal, payoutAddressFor, revertDataOf } from "../src/blox-guard.js";

const now = new Date("2026-12-06T10:00:00Z");
const fresh = { delivered: true, testedAt: "2026-12-06T09:00:00Z" } as const;

describe("a seller's stand-in payout address", () => {
  it("is a valid address and the same every time for the same seller", () => {
    const a = payoutAddressFor("https://seller.example.com/paid/route");
    expect(a).toMatch(/^0x[0-9a-f]{40}$/);
    expect(payoutAddressFor("https://seller.example.com/paid/route")).toBe(a);
  });
  it("ignores the case of the host and a trailing slash, but not the path", () => {
    expect(payoutAddressFor("https://Seller.Example.com/paid/route/")).toBe(payoutAddressFor("https://seller.example.com/paid/route"));
    expect(payoutAddressFor("https://seller.example.com/other")).not.toBe(payoutAddressFor("https://seller.example.com/paid/route"));
  });
  it("ignores the query string, so a changing request id does not make a new payee", () => {
    expect(payoutAddressFor("https://seller.example.com/paid?x=1")).toBe(payoutAddressFor("https://seller.example.com/paid?x=2"));
  });
});

describe("who gets cleared: the same rule the buyer uses on Hedera", () => {
  it("clears a retry-safe seller with a fresh test", () => {
    expect(clearanceFor({ ...fresh, retrySafe: "yes" }, now)).toBe(true);
  });
  it("does not clear a seller that charged twice", () => {
    expect(clearanceFor({ ...fresh, retrySafe: "no" }, now)).toBe(false);
  });
  it("does not clear an unknown result, a missing record, a stale test or a seller that delivered nothing", () => {
    expect(clearanceFor({ ...fresh, retrySafe: "unknown" }, now)).toBe(false);
    expect(clearanceFor(null, now)).toBe(false);
    expect(clearanceFor({ retrySafe: "yes", delivered: true, testedAt: "2026-12-01T00:00:00Z" }, now)).toBe(false);
    expect(clearanceFor({ retrySafe: "yes", delivered: false, testedAt: fresh.testedAt }, now)).toBe(false);
  });
  it("keeps a reference that is the hash of the seller url", () => {
    expect(clearanceRef("https://seller.example.com/x")).toMatch(/^0x[0-9a-f]{64}$/);
    expect(clearanceRef("https://seller.example.com/x")).not.toBe(clearanceRef("https://seller.example.com/y"));
  });
});

describe("which rule refused a call", () => {
  it("names the Account's own whitelist", () => {
    expect(explainRefusal(new Error("execution reverted: TargetNotWhitelisted(0xabc, 0xa9059cbb)"))).toMatchObject({ by: "governed account", name: "TargetNotWhitelisted" });
  });
  it("names the token's recipient check, also when it is buried in a cause chain", () => {
    const inner = Object.assign(new Error("boom"), { data: { errorName: "RecipientNotCleared" } });
    const outer = Object.assign(new Error("call failed"), { cause: { cause: inner } });
    expect(explainRefusal(outer)).toMatchObject({ by: "gated token", name: "RecipientNotCleared" });
  });
  it("names a key that tried to change the rules", () => {
    expect(explainRefusal({ shortMessage: "reverted with SignerNotAuthorized(0x1)" })).toMatchObject({ by: "role rules", name: "SignerNotAuthorized" });
    expect(explainRefusal("NoPermission(0x2)")).toMatchObject({ by: "role rules", name: "NoPermission" });
  });
  it("does not guess: an unknown failure stays unknown and keeps its first line", () => {
    const r = explainRefusal(new Error("insufficient funds for gas\nmore detail"));
    expect(r).toMatchObject({ by: "unknown", name: "unknown" });
    expect(r.plain).toBe("insufficient funds for gas");
  });
  it("copes with nothing at all", () => {
    expect(explainRefusal(undefined).by).toBe("unknown");
  });
});

// Revert data copied from two real refused transactions on Sepolia (see web/bloxchain.json).
const NOT_WHITELISTED = "0x1fe7e0ac00000000000000000000000090a03f66067437109f9dadf63192953f2cfba7b1a9059cbb00000000000000000000000000000000000000000000000000000000";
const NOT_AUTHORIZED = "0x3b94fe24000000000000000000000000ab19956627ba6ec1377ab7576c99a8ba3823fe58";

describe("reading a refusal from revert data", () => {
  it("names a token the Account does not allow, with the token and the function", () => {
    const text = describeRevert(NOT_WHITELISTED);
    expect(text).toMatch(/^TargetNotWhitelisted\(0x90A03F66067437109f9dAdF63192953F2cFBa7b1, 0xa9059cbb\)$/);
    expect(explainRefusal(text)).toMatchObject({ by: "governed account", name: "TargetNotWhitelisted" });
  });
  it("names a key that signed something it may not", () => {
    const text = describeRevert(NOT_AUTHORIZED);
    expect(text).toMatch(/^SignerNotAuthorized\(0xAb19956627Ba6eC1377Ab7576c99A8BA3823Fe58\)$/);
    expect(explainRefusal(text)).toMatchObject({ by: "role rules", name: "SignerNotAuthorized" });
  });
  it("keeps data it does not know visible instead of guessing", () => {
    expect(describeRevert("0xdeadbeef")).toBe("unknown error 0xdeadbeef");
    expect(explainRefusal(describeRevert("0xdeadbeef")).by).toBe("unknown");
  });
  it("finds the data however deep the client error nests it", () => {
    expect(revertDataOf({ cause: { cause: { data: NOT_AUTHORIZED } } })).toBe(NOT_AUTHORIZED);
    expect(revertDataOf({ cause: { data: { data: NOT_WHITELISTED } } })).toBe(NOT_WHITELISTED);
    expect(revertDataOf(new Error("no data here"))).toBeUndefined();
    expect(revertDataOf(undefined)).toBeUndefined();
  });
});
