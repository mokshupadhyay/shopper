import { describe, expect, it } from "vitest";
import { PrivateKey } from "@x402/hedera";
import { PAYMENT_IDENTIFIER, createBuyer, type Ledger } from "../src/buyer.js";
import { requestKey } from "../src/guard.js";

const URL = "http://seller.test/quote";
const KEY = PrivateKey.generateECDSA().toStringRaw(); // a throwaway key made for this test run; nothing is sent anywhere
const required = Buffer.from(JSON.stringify({
  x402Version: 2, error: "Payment required", resource: { url: URL, description: "", mimeType: "" },
  accepts: [{ scheme: "exact", network: "hedera:testnet", amount: "1000", asset: "0.0.0", payTo: "0.0.2002", maxTimeoutSeconds: 300, extra: { feePayer: "0.0.3003" } }],
})).toString("base64");

// A seller on a bad line. It asks for payment; what happens to a request that carries one is up to the test.
function seller(onPaid: () => Response) {
  const s = { paidCalls: 0, fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : new Request(input, init);
    if (!req.headers.has("payment-signature")) return new Response("{}", { status: 402, headers: { "payment-required": required } });
    s.paidCalls++;
    return onPaid();
  }) as typeof fetch };
  return s;
}
const memory = (): Ledger & { all: Map<string, string[]> } => { const all = new Map<string, string[]>(); return { all, get: (k) => all.get(k) ?? [], add: (k, t) => void all.set(k, [...(all.get(k) ?? []), t]) }; };
const buyerWith = (s: { fetch: typeof fetch }, ledger: Ledger, fetchTx: (id: string) => Promise<{ result: string; consensus_timestamp: string }[] | null>) =>
  createBuyer({ accountId: "0.0.1001", privateKey: KEY, network: "hedera:testnet", ledger, salt: "t", fetch: s.fetch, fetchTx });
const lost = () => { throw new TypeError("fetch failed"); }; // the payment was sent; the answer never arrives

describe("the guard records a payment before it is sent", () => {
  it("an answer that never arrives still leaves the transaction id in the ledger", async () => {
    const s = seller(lost), ledger = memory();
    await expect(buyerWith(s, ledger, async () => null).payGuarded(URL)).rejects.toThrow("fetch failed");
    expect(s.paidCalls).toBe(1);
    const ids = ledger.get(requestKey("t", "GET", URL));
    expect(ids).toHaveLength(1);
    expect(ids[0]).toMatch(/^0\.0\.\d+@\d+\.\d+$/);
  });
  it("the retry after a lost answer does not pay while the first payment may still settle", async () => {
    const s = seller(lost), ledger = memory(), buyer = buyerWith(s, ledger, async () => null);
    await expect(buyer.payGuarded(URL)).rejects.toThrow();
    const again = await buyer.payGuarded(URL);
    expect(again.verdict.action).toBe("wait");
    expect(again.txId).toBeUndefined();
    expect(s.paidCalls).toBe(1); // no second payment was sent
  });
  it("the retry does not pay when Hedera shows the first payment settled", async () => {
    const s = seller(lost), ledger = memory();
    await expect(buyerWith(s, ledger, async () => null).payGuarded(URL)).rejects.toThrow();
    const again = await buyerWith(s, ledger, async () => [{ result: "SUCCESS", consensus_timestamp: "1796000000.000000001" }]).payGuarded(URL);
    expect(again.verdict).toMatchObject({ action: "paid", txId: ledger.get(requestKey("t", "GET", URL))[0] });
    expect(s.paidCalls).toBe(1);
  });
  it("records one id per payment when the answer does arrive", async () => {
    const s = seller(() => new Response("{\"ok\":1}", { status: 200 })), ledger = memory();
    const first = await buyerWith(s, ledger, async () => null).payGuarded(URL);
    expect(first.res?.status).toBe(200);
    expect(ledger.get(requestKey("t", "GET", URL))).toEqual([first.txId]);
  });
  it("the plain client, which is not guarded, writes nothing to the ledger", async () => {
    const s = seller(() => new Response("{\"ok\":1}", { status: 200 })), ledger = memory();
    const r = await buyerWith(s, ledger, async () => null).pay(URL, "some-idempotency-key");
    expect(r.txId).toMatch(/^0\.0\.\d+@/);
    expect(ledger.all.size).toBe(0);
  });
});

describe("a seller that follows the x402 payment-identifier extension", () => {
  const offer = JSON.parse(Buffer.from(required, "base64").toString("utf8"));
  const declaring = (info: object) => Buffer.from(JSON.stringify({ ...offer, extensions: { [PAYMENT_IDENTIFIER]: { info, schema: { type: "object" } } } })).toString("base64");
  // It looks only inside the payment, never at a header: a payment whose id it has seen is answered and not charged again.
  function standardSeller(header: string) {
    const s = { payments: [] as { id: unknown; transaction: string; declared: unknown }[], charged: 0, fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = input instanceof Request ? input : new Request(input, init), sig = req.headers.get("payment-signature");
      if (!sig) return new Response("{}", { status: 402, headers: { "payment-required": header } });
      const payload = JSON.parse(Buffer.from(sig, "base64").toString("utf8")), ext = payload.extensions?.[PAYMENT_IDENTIFIER];
      const seen = ext?.info?.id !== undefined && s.payments.some((p) => p.id === ext.info.id);
      s.payments.push({ id: ext?.info?.id, transaction: payload.payload.transaction, declared: ext });
      if (!seen) s.charged++;
      return new Response("{\"ok\":1}", { status: 200 });
    }) as typeof fetch };
    return s;
  }
  const key = "3f0c2a5e-7b1d-4e6f-9a8b-0c1d2e3f4a5b";

  it("gets the idempotency key inside both payments, so the retry is not charged", async () => {
    const s = standardSeller(declaring({ required: false })), buyer = buyerWith(s, memory(), async () => null);
    const first = await buyer.pay(URL, key), again = await buyer.pay(URL, key);
    expect(s.payments.map((p) => p.id)).toEqual([key, key]);
    expect(s.payments[0].transaction).not.toBe(s.payments[1].transaction); // the retry offered a fresh payment
    expect(again.txId).not.toBe(first.txId);
    expect(s.charged).toBe(1);
    expect(s.payments[0].declared).toEqual({ info: { required: false, id: key }, schema: { type: "object" } }); // what the seller declared is kept
  });
  it("a different request carries a different id, and is charged", async () => {
    const s = standardSeller(declaring({ required: false })), buyer = buyerWith(s, memory(), async () => null);
    await buyer.pay(URL, key);
    await buyer.pay(URL, "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a");
    expect(s.charged).toBe(2);
  });
  it("the guarded buyer sends its request key as the id", async () => {
    const s = standardSeller(declaring({ required: true })), buyer = buyerWith(s, memory(), async () => null);
    await buyer.payGuarded(URL);
    expect(s.payments[0].id).toBe(requestKey("t", "GET", URL));
  });
  it("a seller that does not declare the extension gets no id", async () => {
    const s = standardSeller(required), buyer = buyerWith(s, memory(), async () => null);
    await buyer.pay(URL, key);
    expect(s.payments[0].declared).toBeUndefined();
  });
  it("a key that is not a valid payment id is left out of the payment, and an id never leaks into the next payment", async () => {
    const s = standardSeller(declaring({ required: false })), buyer = buyerWith(s, memory(), async () => null);
    await buyer.pay(URL, key);
    await buyer.pay(URL, "too short");
    await buyer.pay(URL);
    expect(s.payments.map((p) => p.id)).toEqual([key, undefined, undefined]);
  });
});
