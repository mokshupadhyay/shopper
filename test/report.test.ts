import { describe, expect, it } from "vitest";
import { summarize, toMarkdown } from "../src/report.js";
import type { ProbeResult } from "../src/probe.js";

const base: ProbeResult = {
  v: 1,
  seller: "http://seller.example/quote",
  testedAt: "2026-12-04T12:00:00.000Z",
  quote: { network: "hedera:testnet", asset: "0.0.0", amount: "1000000", payTo: "0.0.9", advertisesIdempotency: true },
  delivered: true,
  latencyMs: 1234,
  bodySha256: "abc123",
  payments: ["0.0.7@1796000000.000000001"],
  retrySafe: "yes",
  idempotencyAdvertised: true,
  priceChangedOnRetry: false,
  notes: [],
};

const result = (over: Partial<ProbeResult>): ProbeResult => ({ ...base, ...over });

describe("summarize", () => {
  it("retry-safe yes says the retry was served without a second charge", () => {
    const s = summarize(result({ retrySafe: "yes", payments: ["0.0.7@1.2"] }));
    expect(s).toBe(
      "Delivered after payment. Retry-safe: yes. A repeated request was served again without a second charge.",
    );
  });

  it("retry-safe no counts the settled payments", () => {
    const s = summarize(result({ retrySafe: "no", payments: ["0.0.7@1.2", "0.0.7@1.3"] }));
    expect(s).toBe(
      "Delivered after payment. Retry-safe: no. A repeated request was charged twice (2 settled payments).",
    );
  });

  it("retry-safe unknown does not claim more than it knows", () => {
    expect(summarize(result({ retrySafe: "unknown", payments: [] }))).toBe(
      "Delivered after payment. Retry-safe: unknown.",
    );
  });

  it("delivered false opens with nothing was delivered", () => {
    const s = summarize(result({ delivered: false, retrySafe: "unknown", payments: [] }));
    expect(s).toBe("Nothing was delivered. Retry-safe: unknown.");
  });
});

describe("toMarkdown", () => {
  it("shows the seller, tested time and the summary", () => {
    const md = toMarkdown(result({}));
    expect(md).toContain("# Seller test: http://seller.example/quote");
    expect(md).toContain("Tested 2026-12-04T12:00:00.000Z.");
    expect(md).toContain(summarize(result({})));
  });

  it("shows an HBAR price for asset 0.0.0", () => {
    expect(toMarkdown(result({}))).toContain("| Price | 0.01 HBAR |");
  });

  it("shows not quoted when there is no quote", () => {
    const md = toMarkdown(result({ quote: null, delivered: false, retrySafe: "unknown", payments: [] }));
    expect(md).toContain("| Price | not quoted |");
  });

  it("shows the raw amount and asset id for a non-HBAR asset", () => {
    const md = toMarkdown(
      result({
        quote: { network: "hedera:testnet", asset: "0.0.5449", amount: "250000", payTo: "0.0.9", advertisesIdempotency: false },
      }),
    );
    expect(md).toContain("| Price | 250000 (asset 0.0.5449) |");
    expect(md).not.toContain("HBAR");
  });

  it("marks a price change on retry", () => {
    expect(toMarkdown(result({ priceChangedOnRetry: true }))).toContain("| Price changed on retry | yes |");
    expect(toMarkdown(result({ priceChangedOnRetry: false }))).toContain("| Price changed on retry | no |");
  });

  it("lists notes when present", () => {
    const md = toMarkdown(result({ notes: ["unpaid call answered 200, not 402", "first payment did not settle"] }));
    expect(md).toContain("## Notes");
    expect(md).toContain("- unpaid call answered 200, not 402");
    expect(md).toContain("- first payment did not settle");
  });

  it("omits the notes section when there are none", () => {
    expect(toMarkdown(result({ notes: [] }))).not.toContain("## Notes");
  });

  it("links settled payments on testnet by default", () => {
    const md = toMarkdown(result({ payments: ["0.0.7@1796000000.000000001", "0.0.7@1796000002.000000002"] }));
    expect(md).toContain(
      "- [0.0.7@1796000000.000000001](https://hashscan.io/testnet/transaction/0.0.7@1796000000.000000001)",
    );
    expect(md).toContain(
      "- [0.0.7@1796000002.000000002](https://hashscan.io/testnet/transaction/0.0.7@1796000002.000000002)",
    );
  });

  it("uses mainnet links when asked", () => {
    const md = toMarkdown(result({ payments: ["0.0.7@1796000000.000000001"] }), { network: "mainnet" });
    expect(md).toContain("https://hashscan.io/mainnet/transaction/0.0.7@1796000000.000000001");
    expect(md).not.toContain("hashscan.io/testnet");
  });

  it("says so when no payment settled", () => {
    const md = toMarkdown(result({ payments: [], retrySafe: "unknown" }));
    expect(md).toContain("No settled payments.");
  });
});
