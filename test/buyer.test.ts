import { describe, expect, it } from "vitest";
import { PrivateKey } from "@x402/hedera";
import { createBuyer, type Ledger } from "../src/buyer.js";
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
