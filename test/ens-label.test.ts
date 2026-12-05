import { describe, expect, it } from "vitest";
import { receiptOf, retrying, sellerLabel } from "../src/ens.js";

describe("sellerLabel", () => {
  it("keeps host and path, without the known TLD", () => {
    expect(sellerLabel("https://spread-agent.vercel.app/signal/regime")).toBe("spread-agent-signal-regime");
  });

  it("works for a URL with no path", () => {
    expect(sellerLabel("https://Example.com")).toBe("example");
  });

  it("ignores the query string", () => {
    expect(sellerLabel("https://spread-agent.vercel.app/signal/regime?ref=Twitter&utm_source=x")).toBe(
      "spread-agent-signal-regime",
    );
  });

  it("lowers uppercase letters", () => {
    expect(sellerLabel("https://Spread-Agent.Vercel.App/Signal/Regime")).toBe("spread-agent-signal-regime");
  });

  it("collapses repeated symbols to one hyphen", () => {
    expect(sellerLabel("https://spread-agent.vercel.app//a///b---c")).toBe("spread-agent-a-b-c");
  });

  it("has no leading or trailing hyphen", () => {
    const label = sellerLabel("https://spread-agent.vercel.app/--payout--/");
    expect(label).toBe("spread-agent-payout");
    expect(label.startsWith("-")).toBe(false);
    expect(label.endsWith("-")).toBe(false);
  });

  it("cuts a very long URL to at most 60 characters", () => {
    const label = sellerLabel(`https://spread-agent.vercel.app/${"a".repeat(200)}`);
    expect(label.length).toBeLessThanOrEqual(60);
    expect(label.length).toBe(60);
    expect(label.startsWith("spread-agent-a")).toBe(true);
    expect(label.endsWith("-")).toBe(false);
  });

  it("does not cut a long label on a trailing hyphen", () => {
    // 59 chars then a hyphen at position 60: the sliced result must not end with "-".
    const label = sellerLabel(`https://spread-agent.vercel.app/${"b".repeat(46)}-${"c".repeat(40)}`);
    expect(label.length).toBeLessThanOrEqual(60);
    expect(label.endsWith("-")).toBe(false);
  });

  it("throws for something that is not a URL", () => {
    expect(() => sellerLabel("not a url")).toThrow();
  });
});

describe("receiptOf: a receipt the first wait missed", () => {
  const boom = new Error("timed out");
  it("returns the normal result and never asks directly", async () => {
    let asked = 0;
    expect(await receiptOf(async () => "r1", async () => { asked++; return "r2"; })).toBe("r1");
    expect(asked).toBe(0);
  });
  it("asks directly after the wait gives up, and keeps asking until the receipt shows", async () => {
    let asked = 0;
    expect(await receiptOf(async () => { throw boom; }, async () => (++asked < 3 ? null : "found"), 5, 0)).toBe("found");
    expect(asked).toBe(3);
  });
  it("treats an error from the direct check as not found yet", async () => {
    let asked = 0;
    expect(await receiptOf(async () => { throw boom; }, async () => { if (++asked === 1) throw new Error("rpc down"); return "found"; }, 3, 0)).toBe("found");
  });
  it("fails with the original error when the receipt never shows", async () => {
    await expect(receiptOf(async () => { throw boom; }, async () => null, 3, 0)).rejects.toBe(boom);
  });
});

describe("retrying: the dry run of a transaction that follows another one of ours", () => {
  const noWait = () => { const waits: number[] = []; return { waits, sleep: async (ms: number) => void waits.push(ms) }; };
  it("does not ask twice when the first answer is good", async () => {
    let calls = 0; const w = noWait();
    expect(await retrying(async () => { calls++; return "ok"; }, 5, 3000, w.sleep)).toBe("ok");
    expect(calls).toBe(1);
    expect(w.waits).toEqual([]);
  });
  it("asks again after a refusal and returns the first good answer", async () => {
    let calls = 0; const w = noWait();
    const out = await retrying(async () => { if (++calls < 3) throw new Error("reverted: 0xdef545a4"); return calls; }, 5, 3000, w.sleep);
    expect(out).toBe(3);
    expect(w.waits).toEqual([3000, 3000]);
  });
  it("gives up after the last try and reports the last error", async () => {
    let calls = 0; const w = noWait();
    await expect(retrying(async () => { throw new Error(`refused ${++calls}`); }, 3, 10, w.sleep)).rejects.toThrow("refused 3");
    expect(calls).toBe(3);
    expect(w.waits).toHaveLength(2); // no wait after the last try
  });
  it("one try means no second ask", async () => {
    let calls = 0;
    await expect(retrying(async () => { calls++; throw new Error("no"); }, 1, 10, noWait().sleep)).rejects.toThrow("no");
    expect(calls).toBe(1);
  });
});
