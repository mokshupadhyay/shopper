import { describe, expect, it } from "vitest";
import { checkSellerQuote, checkSellerUrl } from "../src/service.js";

describe("checkSellerUrl", () => {
  it("accepts a public https seller", () => expect(checkSellerUrl("https://seller.example.com/quote?x=1").hostname).toBe("seller.example.com"));
  it.each(["http://seller.example.com/q", "ftp://x.y/z", "not a url", "", undefined, 42])("rejects %s", (u) => expect(() => checkSellerUrl(u)).toThrow());
  it.each(["https://localhost/q", "https://127.0.0.1/q", "https://10.0.0.5/q", "https://192.168.1.1/q", "https://172.20.0.1/q", "https://169.254.169.254/latest", "https://[::1]/q", "https://db.internal/q"])(
    "rejects private host %s", (u) => expect(() => checkSellerUrl(u)).toThrow("public host"));
  it("allows local sellers only when asked (local development)", () => expect(checkSellerUrl("http://localhost:4030/fixture/charges-again/quote", true).port).toBe("4030"));
  it("rejects very long input", () => expect(() => checkSellerUrl("https://a.com/" + "x".repeat(600))).toThrow());
});

describe("checkSellerQuote: refuse before the customer pays", () => {
  const net = "hedera:testnet", caps = { "0.0.0": "25000000", "0.0.429274": "50000" };
  const q = (over: object = {}) => ({ network: net, asset: "0.0.0", amount: "1000000", payTo: "0.0.9", advertisesIdempotency: false, ...over });
  it("accepts an affordable HBAR seller", () => expect(() => checkSellerQuote(402, q(), net, caps)).not.toThrow());
  it("accepts a price exactly at the limit", () => expect(() => checkSellerQuote(402, q({ amount: "25000000" }), net, caps)).not.toThrow());
  it("accepts an affordable USDC seller", () => expect(() => checkSellerQuote(402, q({ asset: "0.0.429274", amount: "2000" }), net, caps)).not.toThrow());
  it("rejects a price above the limit", () => expect(() => checkSellerQuote(402, q({ amount: "50000000" }), net, caps)).toThrow("above Shopper's limit"));
  it("rejects an asset Shopper does not pay in", () => expect(() => checkSellerQuote(402, q({ asset: "0.0.777" }), net, caps)).toThrow("does not pay in"));
  it("rejects another network", () => expect(() => checkSellerQuote(402, q({ network: "hedera:mainnet" }), net, caps)).toThrow("does not offer"));
  it("rejects a seller that does not ask for payment", () => expect(() => checkSellerQuote(200, null, net, caps)).toThrow("without asking for payment"));
  it("rejects a 402 with no readable quote", () => expect(() => checkSellerQuote(402, null, net, caps)).toThrow("PAYMENT-REQUIRED"));
  it("rejects a non-numeric amount", () => expect(() => checkSellerQuote(402, q({ amount: "1e9" }), net, caps)).toThrow());
});
