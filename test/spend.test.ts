import { describe, expect, it } from "vitest";
import { dailyGate, hederaGate, outflow, spentSince } from "../src/spend.js";

const ME = "0.0.100", SELLER = "0.0.200", OURS = "0.0.300", USDC = "0.0.429274";
// A real payment has four rows: the fee payer pays the network, the buyer pays the seller.
const payment = (to: string, amount: number) => ({ result: "SUCCESS", transfers: [{ account: "0.0.802", amount: 4000 }, { account: "0.0.900", amount: -4000 }, { account: to, amount }, { account: ME, amount: -amount }] });

describe("outflow: what left the account in one transaction", () => {
  it("counts a payment to an outside seller in full", () => expect(outflow(payment(SELLER, 150000), ME, "0.0.0")).toBe(150000n));
  it("does not count money sent to one of our own accounts", () => expect(outflow(payment(OURS, 1000000), ME, "0.0.0", [OURS])).toBe(0n));
  it("counts only the part that went outside", () => {
    const tx = { result: "SUCCESS", transfers: [{ account: ME, amount: -100 }, { account: OURS, amount: 30 }, { account: SELLER, amount: 70 }] };
    expect(outflow(tx, ME, "0.0.0", [OURS])).toBe(70n);
  });
  it("ignores money coming in", () => expect(outflow({ result: "SUCCESS", transfers: [{ account: ME, amount: 100000000 }, { account: SELLER, amount: -100000000 }] }, ME, "0.0.0")).toBe(0n));
  it("ignores a failed transaction", () => expect(outflow({ ...payment(SELLER, 150000), result: "INSUFFICIENT_PAYER_BALANCE" }, ME, "0.0.0")).toBe(0n));
  it("keeps assets apart: a token payment is not HBAR spending, and the other way round", () => {
    const tx = { result: "SUCCESS", transfers: [{ account: ME, amount: -5 }, { account: "0.0.802", amount: 5 }], token_transfers: [{ token_id: USDC, account: ME, amount: -2000 }, { token_id: USDC, account: SELLER, amount: 2000 }, { token_id: "0.0.777", account: ME, amount: -9 }] };
    expect(outflow(tx, ME, USDC)).toBe(2000n);
    expect(outflow(tx, ME, "0.0.0")).toBe(5n);
  });
  it("refuses an amount it cannot hold exactly", () => expect(() => outflow({ transfers: [{ account: ME, amount: -(2 ** 60) }] }, ME, "0.0.0")).toThrow("safe whole number"));
});

describe("spentSince: the last 24 hours, read from the mirror node", () => {
  const pages: Record<string, unknown> = {
    first: { transactions: [payment(SELLER, 100), payment(OURS, 999)], links: { next: "/api/v1/transactions?page=2" } },
    "/api/v1/transactions?page=2": { transactions: [payment(SELLER, 25)], links: { next: null } },
  };
  it("adds every page and asks for this account since the given time", async () => {
    const asked: string[] = [];
    const fake = (async (url: string) => { asked.push(url); return new Response(JSON.stringify(pages[url.replace("https://m", "")] ?? pages.first)); }) as unknown as typeof fetch;
    expect(await spentSince("https://m", ME, "0.0.0", 1_700_000_000_500, [OURS], fake)).toBe(125n);
    expect(asked[0]).toContain(`account.id=${ME}`);
    expect(asked[0]).toContain("timestamp=gte:1700000000&");
    expect(asked).toHaveLength(2);
  });
  it("fails when the mirror node does not answer properly", async () => {
    const fake = (async () => new Response("no", { status: 502 })) as unknown as typeof fetch;
    await expect(spentSince("https://m", ME, "0.0.0", 0, [], fake)).rejects.toThrow("502");
  });
  it("fails when there is more than it will total, so the number is never a part count", async () => {
    const fake = (async () => new Response(JSON.stringify({ transactions: [], links: { next: "/more" } }))) as unknown as typeof fetch;
    await expect(spentSince("https://m", ME, "0.0.0", 0, [], fake)).rejects.toThrow("too many");
  });
});

describe("dailyGate: refuse a payment that would go over today's limit", () => {
  const limits = { "0.0.0": "1000", [USDC]: "50" };
  const gate = (spent: bigint, clock = { t: 0 }) => ({ clock, g: dailyGate(limits, async () => spent, () => clock.t) });
  it("allows a payment that lands exactly on the limit", async () => expect(await gate(900n).g.refuse("0.0.0", "100")).toBeNull());
  it("refuses a payment that goes one unit over", async () => expect(await gate(900n).g.refuse("0.0.0", "101")).toContain("above the limit of 1000"));
  it("counts a payment it has just signed, before the mirror node shows it", async () => {
    const { g, clock } = gate(800n);
    g.signed("0.0.0", "150");
    expect(await g.refuse("0.0.0", "100")).toContain("1050");
    clock.t = 61_000; // by now the mirror node total includes it, so it is no longer added on top
    expect(await g.refuse("0.0.0", "100")).toBeNull();
  });
  it("keeps assets apart", async () => {
    const { g } = gate(40n);
    g.signed("0.0.0", "900");
    expect(await g.refuse(USDC, "10")).toBeNull();
    expect(await g.refuse(USDC, "11")).toContain("above the limit of 50");
  });
  it("refuses an asset that has no limit", async () => expect(await gate(0n).g.refuse("0.0.777", "1")).toContain("no limit is set"));
  it.each(["1e3", "-5", "1.5", "", "0x10"])("refuses the amount %j", async (a) => expect(await gate(0n).g.refuse("0.0.0", a)).toContain("not a whole number"));
  it("refuses when the total cannot be read, instead of guessing", async () => {
    const g = dailyGate(limits, async () => { throw new Error("mirror down"); });
    expect(await g.refuse("0.0.0", "1")).toContain("could not read");
  });
  it("reports limit and total as text, never as floating point", async () => {
    const { g } = gate(123n);
    g.signed("0.0.0", "7");
    expect(await g.status("0.0.0")).toEqual({ asset: "0.0.0", limit: "1000", spentLast24h: "130" });
  });
});

describe("hederaGate: the gate wired to the mirror node", () => {
  it("reads the total once for a burst of checks", async () => {
    let calls = 0;
    const fake = (async () => { calls++; return new Response(JSON.stringify({ transactions: [payment(SELLER, 400)], links: { next: null } })); }) as unknown as typeof fetch;
    const g = hederaGate("https://m", ME, { "0.0.0": "1000" }, [], fake);
    expect(await g.refuse("0.0.0", "600")).toBeNull();
    expect(await g.refuse("0.0.0", "601")).toContain("above the limit");
    expect(calls).toBe(1);
  });
  it("does not keep a failed read: it refuses, then asks again", async () => {
    let calls = 0;
    const fake = (async () => { calls++; return calls === 1 ? new Response("no", { status: 503 }) : new Response(JSON.stringify({ transactions: [], links: { next: null } })); }) as unknown as typeof fetch;
    const g = hederaGate("https://m", ME, { "0.0.0": "1000" }, [], fake);
    expect(await g.refuse("0.0.0", "1")).toContain("could not read");
    expect(await g.refuse("0.0.0", "1")).toBeNull();
    expect(calls).toBe(2);
  });
});
