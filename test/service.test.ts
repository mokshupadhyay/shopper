import { describe, expect, it } from "vitest";
import { checkSellerUrl } from "../src/service.js";

describe("checkSellerUrl", () => {
  it("accepts a public https seller", () => expect(checkSellerUrl("https://seller.example.com/quote?x=1").hostname).toBe("seller.example.com"));
  it.each(["http://seller.example.com/q", "ftp://x.y/z", "not a url", "", undefined, 42])("rejects %s", (u) => expect(() => checkSellerUrl(u)).toThrow());
  it.each(["https://localhost/q", "https://127.0.0.1/q", "https://10.0.0.5/q", "https://192.168.1.1/q", "https://172.20.0.1/q", "https://169.254.169.254/latest", "https://[::1]/q", "https://db.internal/q"])(
    "rejects private host %s", (u) => expect(() => checkSellerUrl(u)).toThrow("public host"));
  it("allows local sellers only when asked (local development)", () => expect(checkSellerUrl("http://localhost:4030/fixture/charges-again/quote", true).port).toBe("4030"));
  it("rejects very long input", () => expect(() => checkSellerUrl("https://a.com/" + "x".repeat(600))).toThrow());
});
