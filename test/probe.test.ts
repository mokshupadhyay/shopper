import { describe, expect, it } from "vitest";
import { classifyRetry, parseQuote, probeSeller } from "../src/probe.js";
import { requestInit, type Buyer } from "../src/buyer.js";

const header = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64");
const accepts = [{ network: "hedera:testnet", asset: "0.0.0", amount: "1000000", payTo: "0.0.9" }];

describe("parseQuote", () => {
  it("reads price and payee", () => expect(parseQuote(header({ accepts }))).toEqual({ ...accepts[0], advertisesIdempotency: false }));
  it("sees the payment-identifier extension", () => expect(parseQuote(header({ accepts, extensions: { "payment-identifier": {} } }))?.advertisesIdempotency).toBe(true));
  it("sees a seller's own idempotency extension", () => expect(parseQuote(header({ accepts, extensions: { idempotency: {} } }))?.advertisesIdempotency).toBe(true));
  it("ignores unrelated extensions", () => expect(parseQuote(header({ accepts, extensions: { bazaar: {} } }))?.advertisesIdempotency).toBe(false));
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

describe("probeSeller when the mirror node is unreliable", () => {
  it("asks again after one failed read, and still reports both payments", async () => {
    const w = world(false);
    let calls = 0;
    const flaky = async (id: string) => { if (calls++ === 0) throw new Error("mirror node answered 503"); return w.fetchTx(id); };
    const r = await probeSeller("http://seller/quote", { ...w, fetchTx: flaky, settleWaitMs: 500, pollMs: 1 });
    expect(r.retrySafe).toBe("no");
    expect(r.payments).toHaveLength(2);
  });
  it("fails the test when the mirror node never answers, instead of calling the seller retry-safe", async () => {
    const w = world(false);
    const down = async () => { throw new Error("mirror node answered 503"); };
    await expect(probeSeller("http://seller/quote", { ...w, fetchTx: down, settleWaitMs: 20, pollMs: 1 })).rejects.toThrow("503");
  });
});

describe("sellers that offer several networks or want a POST", () => {
  const both = [{ network: "hedera:mainnet", asset: "0.0.456858", amount: "3000", payTo: "0.0.1" }, { network: "hedera:testnet", asset: "0.0.429274", amount: "2000", payTo: "0.0.2" }];
  it("reports the offer on the buyer's own network", () => expect(parseQuote(header({ accepts: both }), "hedera:testnet")).toMatchObject({ asset: "0.0.429274", amount: "2000", payTo: "0.0.2" }));
  it("falls back to the first offer when the network is not offered", () => expect(parseQuote(header({ accepts: both }), "hedera:previewnet")?.payTo).toBe("0.0.1"));
  it("a plain request is a GET with only the idempotency key", () => expect(requestInit({}, "k")).toEqual({ method: "GET", headers: { "idempotency-key": "k" } }));
  it("a body makes it a JSON POST", () => expect(requestInit({ body: "{\"a\":1}" }, "k")).toEqual({ method: "POST", headers: { "idempotency-key": "k", "content-type": "application/json" }, body: "{\"a\":1}" }));
  it("sends the same body on the unpaid call, the paid call and the retry, and records the method but not the body", async () => {
    const seen: (string | undefined)[] = [];
    const f = (async (_u: string, init?: RequestInit) => { seen.push(init?.body as string); return new Response("{}", { status: 402, headers: { "payment-required": header({ accepts }) } }); }) as unknown as typeof fetch;
    const buyer: Buyer = { async pay(_u, _k, req) { seen.push(req?.body); return { res: new Response("{\"ok\":1}", { status: 200 }), txId: "0.0.5@1700000000.000000001" }; }, async payGuarded() { return { verdict: { action: "pay" } }; } };
    const r = await probeSeller("https://s.example/v1/chat", { buyer, fetchTx: async () => [{ result: "SUCCESS", consensus_timestamp: "1" }], fetch: f, settleWaitMs: 0 }, { body: "{\"q\":1}" });
    expect(seen).toEqual(["{\"q\":1}", "{\"q\":1}", "{\"q\":1}", "{\"q\":1}"]);
    expect(r.method).toBe("POST");
    expect(JSON.stringify(r)).not.toContain("\\\"q\\\"");
  });
});
