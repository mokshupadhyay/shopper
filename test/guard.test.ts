import { describe, expect, it } from "vitest";
import { MAX_VALID_MS, MIRROR_LAG_MS, mirrorFetcher, reconcile, reconcileAll, requestKey, toMirrorId, validStartMs } from "../src/guard.js";

const TX = "0.0.1234@1796000000.000000042";
const START = 1796000000_000;
const none = async () => null;

describe("transaction id", () => {
  it("converts to the mirror node form", () => expect(toMirrorId(TX)).toBe("0.0.1234-1796000000-000000042"));
  it("pads short nanos", () => expect(toMirrorId("0.0.5@10.5")).toBe("0.0.5-10-000000005"));
  it("reads the valid-start time", () => expect(validStartMs(TX)).toBe(START));
  it("rejects other strings", () => expect(() => toMirrorId("0xabc")).toThrow());
});

describe("reconcile", () => {
  it("settled payment: do not pay again", async () => {
    const v = await reconcile(TX, async () => [{ result: "SUCCESS", consensus_timestamp: "1796000003.1" }], START + 5000);
    expect(v).toEqual({ action: "paid", txId: TX, consensusTimestamp: "1796000003.1" });
  });
  it("not seen yet, inside the window: wait", async () => {
    const v = await reconcile(TX, none, START + 60_000);
    expect(v).toEqual({ action: "wait", txId: TX, retryAfterMs: MAX_VALID_MS + MIRROR_LAG_MS - 60_000 });
  });
  it("still waits at 180 s because the mirror node can lag", async () => {
    expect((await reconcile(TX, none, START + MAX_VALID_MS)).action).toBe("wait");
  });
  it("not seen after the window: safe to pay", async () => {
    expect(await reconcile(TX, none, START + MAX_VALID_MS + MIRROR_LAG_MS)).toEqual({ action: "pay" });
  });
  it("recorded failure: safe to pay at once", async () => {
    const v = await reconcile(TX, async () => [{ result: "INSUFFICIENT_PAYER_BALANCE", consensus_timestamp: "1.1" }], START + 1000);
    expect(v).toEqual({ action: "pay" });
  });
  it("a mirror node error is not treated as 'not paid'", async () => {
    const f = mirrorFetcher("http://m", (async () => new Response("", { status: 503 })) as typeof fetch);
    await expect(reconcile(TX, f, START)).rejects.toThrow("503");
  });
  it("gives up on a mirror node that does not answer, instead of waiting on it for minutes", async () => {
    // A fetch that never answers on its own: it only ends when the time limit cancels it.
    const stalled = ((_u: string, init?: RequestInit) => new Promise((_ok, no) => init?.signal?.addEventListener("abort", () => no(init.signal!.reason)))) as unknown as typeof fetch;
    const t0 = Date.now();
    await expect(mirrorFetcher("http://m", stalled, 30)("0.0.1234-1796000000-000000042")).rejects.toThrow();
    expect(Date.now() - t0).toBeLessThan(2000);
  });
  it("404 from the mirror node means no record", async () => {
    const f = mirrorFetcher("http://m", (async () => new Response("", { status: 404 })) as typeof fetch);
    expect((await reconcile(TX, f, START + 1000)).action).toBe("wait");
  });
});

describe("reconcileAll", () => {
  const OLD = "0.0.1234@1795000000.000000001";
  it("one settled payment among several stops the retry", async () => {
    const v = await reconcileAll([OLD, TX], async (id) => (id.includes("1796") ? [{ result: "SUCCESS", consensus_timestamp: "9.9" }] : null), START + 1000);
    expect(v.action).toBe("paid");
  });
  it("waits when any earlier payment may still settle", async () => {
    expect((await reconcileAll([OLD, TX], none, START + 1000)).action).toBe("wait");
  });
  it("pays when there is no earlier payment", async () => expect(await reconcileAll([], none)).toEqual({ action: "pay" }));
});

describe("requestKey", () => {
  it("is stable, salted and sensitive to the body", () => {
    const a = requestKey("s", "post", "http://x/a", "{}");
    expect(a).toBe(requestKey("s", "POST", "http://x/a", "{}"));
    expect(a).not.toBe(requestKey("t", "POST", "http://x/a", "{}"));
    expect(a).not.toBe(requestKey("s", "POST", "http://x/a", "{ }"));
  });
});
