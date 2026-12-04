import { describe, expect, it } from "vitest";
import { loadTest } from "../src/report-cli.js";

const TOPIC = "0.0.11726902";
const SEQ = 3;

const message = (o: unknown): string => JSON.stringify({ message: Buffer.from(JSON.stringify(o)).toString("base64") });

const record = {
  kind: "seller_test",
  fixture: false,
  requestedBy: "agent",
  v: 1,
  seller: "http://seller.example/quote",
  testedAt: "2026-12-04T12:00:00.000Z",
  quote: { network: "hedera:testnet", asset: "0.0.0", amount: "1000000", payTo: "0.0.9", advertisesIdempotency: false },
  delivered: true,
  latencyMs: 1200,
  bodySha256: "abc",
  payments: ["0.0.7@1796000000.000000001"],
  retrySafe: "yes",
  idempotencyAdvertised: false,
  priceChangedOnRetry: false,
  notes: [],
};

function fakeFetch(body: string, status = 200) {
  const seen: string[] = [];
  const f = (async (url: string) => {
    seen.push(url);
    return new Response(body, { status });
  }) as unknown as typeof fetch;
  return { f, seen };
}

describe("loadTest", () => {
  it("decodes a seller_test message and keeps extra fields", async () => {
    const { f } = fakeFetch(message(record));
    const r = await loadTest(TOPIC, SEQ, { fetch: f });

    expect(r.seller).toBe("http://seller.example/quote");
    expect(r.retrySafe).toBe("yes");
    expect(r.payments).toEqual(["0.0.7@1796000000.000000001"]);
    expect((r as ProbeResultExtras).kind).toBe("seller_test");
    expect((r as ProbeResultExtras).fixture).toBe(false);
    expect((r as ProbeResultExtras).requestedBy).toBe("agent");
  });

  it("requests the right mirror node URL by default", async () => {
    const { f, seen } = fakeFetch(message(record));
    await loadTest(TOPIC, SEQ, { fetch: f });

    expect(seen).toEqual([`https://testnet.mirrornode.hedera.com/api/v1/topics/${TOPIC}/messages/${SEQ}`]);
  });

  it("uses a custom mirror URL", async () => {
    const { f, seen } = fakeFetch(message(record));
    await loadTest(TOPIC, SEQ, { fetch: f, mirrorUrl: "http://mirror.local" });

    expect(seen).toEqual([`http://mirror.local/api/v1/topics/${TOPIC}/messages/${SEQ}`]);
  });

  it("throws a clear error on a non-OK status", async () => {
    const { f } = fakeFetch("", 503);
    await expect(loadTest(TOPIC, SEQ, { fetch: f })).rejects.toThrow(/503/);
  });

  it("throws a clear error when the message is not JSON", async () => {
    const body = JSON.stringify({ message: Buffer.from("not json at all").toString("base64") });
    const { f } = fakeFetch(body);
    await expect(loadTest(TOPIC, SEQ, { fetch: f })).rejects.toThrow(/not valid JSON/);
  });

  it("throws a clear error when the kind is not seller_test", async () => {
    const { f } = fakeFetch(message({ kind: "retry_demo", ok: true }));
    await expect(loadTest(TOPIC, SEQ, { fetch: f })).rejects.toThrow(/not a seller_test/);
  });
});

// The record carries fields beyond ProbeResult, and they must survive the round trip.
type ProbeResultExtras = { kind?: string; fixture?: boolean; requestedBy?: string };
