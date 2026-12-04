import { describe, expect, it } from "vitest";
import { classifyRetry, parseQuote, probeSeller } from "../src/probe.js";
import type { Buyer } from "../src/buyer.js";

const header = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64");
const accepts = [{ network: "hedera:testnet", asset: "0.0.0", amount: "1000000", payTo: "0.0.9" }];

describe("parseQuote", () => {
  it("reads price and payee", () => expect(parseQuote(header({ accepts }))).toEqual({ ...accepts[0], advertisesIdempotency: false }));
  it("sees the payment-identifier extension", () => expect(parseQuote(header({ accepts, extensions: { "payment-identifier": {} } }))?.advertisesIdempotency).toBe(true));
  it("returns null for junk", () => { expect(parseQuote("%%%")).toBeNull(); expect(parseQuote(null)).toBeNull(); expect(parseQuote(header({}))).toBeNull(); });
});

describe("classifyRetry", () => {
  it("two settled payments: not retry-safe", () => expect(classifyRetry({ firstSettled: true, secondSettled: true, secondStatus: 200 })).toBe("no"));
  it("served again without a second payment: retry-safe", () => expect(classifyRetry({ firstSettled: true, secondSettled: false, secondStatus: 200 })).toBe("yes"));
  it("no first payment: unknown", () => expect(classifyRetry({ firstSettled: false, secondSettled: false, secondStatus: 200 })).toBe("unknown"));
  it("not charged but not served: unknown", () => expect(classifyRetry({ firstSettled: true, secondSettled: false, secondStatus: 500 })).toBe("unknown"));
});

// A fake seller and buyer, so the whole probe runs without a network.
function world(retrySafe: boolean) {
  const paidKeys = new Set<string>();
  let n = 0;
  const settledTx = new Set<string>();
  const fetchFake = (async (_u: string, init?: RequestInit) => {
    const key = (init?.headers as Record<string, string>)["idempotency-key"]!;
    if (retrySafe && paidKeys.has(key)) return new Response("{\"ok\":1}", { status: 200 });
    return new Response("{}", { status: 402, headers: { "payment-required": header({ accepts }) } });
  }) as unknown as typeof fetch;
  const buyer: Buyer = {
    async pay(_url, key) {
      if (retrySafe && key && paidKeys.has(key)) return { res: new Response("{\"ok\":1}", { status: 200 }) }; // no 402, so no payment
      const txId = `0.0.7@17960000${String(n++).padStart(2, "0")}.000000001`;
      settledTx.add(txId.replace("@", "-").replace(/\.(\d{9})$/, "-$1"));
      if (key) paidKeys.add(key);
      return { res: new Response("{\"ok\":1}", { status: 200 }), txId };
    },
    payGuarded: async () => ({ verdict: { action: "pay" } }),
  };
  const fetchTx = async (id: string) => (settledTx.has(id) ? [{ result: "SUCCESS", consensus_timestamp: "1.1" }] : null);
  return { buyer, fetchTx, fetch: fetchFake, settleWaitMs: 0, now: () => new Date("2026-12-04T12:00:00Z") };
}

describe("probeSeller", () => {
  it("a seller that charges every payment is reported as not retry-safe, with both payments", async () => {
    const r = await probeSeller("http://seller/quote", world(false));
    expect(r.retrySafe).toBe("no");
    expect(r.payments).toHaveLength(2);
    expect(r.delivered).toBe(true);
    expect(r.quote?.amount).toBe("1000000");
    expect(r.idempotencyAdvertised).toBe(false);
  });
  it("a seller that honours the idempotency key is reported as retry-safe, with one payment", async () => {
    const r = await probeSeller("http://seller/quote", world(true));
    expect(r.retrySafe).toBe("yes");
    expect(r.payments).toHaveLength(1);
    expect(r.priceChangedOnRetry).toBe(false);
  });
});
