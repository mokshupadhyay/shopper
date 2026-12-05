import { describe, expect, it } from "vitest";
import { KeyReused, PAYMENT_IDENTIFIER, checkKey, findLogged, keyHash, paymentIdOf, paymentIdentifierDeclaration, replayStore, requestKeyOf, type PaidRun } from "../src/replay.js";

const KEY = "3f1c9a52-7d7e-4a37-9d0b-2a51c0a1e001", OTHER = "9b2e4c11-0a6f-4f0e-8a44-6f1d2b7c9002";
const URL_A = "https://seller.example.com/quote", URL_B = "https://other.example.com/quote";
const nothing = async () => null;

describe("keyHash: what the public log holds in place of the key", () => {
  it("is 32 hex characters, the same every time, and not the key", () => {
    expect(keyHash(KEY)).toMatch(/^[0-9a-f]{32}$/);
    expect(keyHash(KEY)).toBe(keyHash(KEY));
    expect(keyHash(KEY)).not.toBe(keyHash(OTHER));
    expect(keyHash(KEY)).not.toContain(KEY.slice(0, 8));
  });
});

describe("checkKey: which Idempotency-Key a client may send", () => {
  it("no header means no key", () => { expect(checkKey(undefined)).toBeNull(); expect(checkKey("")).toBeNull(); });
  it("accepts a UUID", () => expect(checkKey(KEY)).toBe(KEY));
  it.each(["1", "retry", "short-key-15chr", "has a space in the middle", "x".repeat(201), "line\nbreak-in-the-key-0001"])("refuses %j", (k) => expect(() => checkKey(k)).toThrow("16 to 200"));
});

describe("replayStore: a repeated key gets the first paid result, and is not charged again", () => {
  it("knows nothing about a new key, and asks the log for it by hash", async () => {
    const asked: string[] = [];
    const s = replayStore<object>(async (h) => { asked.push(h); return null; });
    expect(await s.find(KEY, URL_A)).toBeNull();
    expect(asked).toEqual([keyHash(KEY)]);
  });
  it("gives the first result back once the paid run has finished, without going to the log", async () => {
    let lookups = 0;
    const s = replayStore<object>(async () => { lookups++; return null; });
    s.begin(KEY, URL_A)!({ retrySafe: "yes" });
    expect(await s.find(KEY, URL_A)).toEqual({ retrySafe: "yes" });
    expect(lookups).toBe(0);
  });
  it("a retry that arrives while the first run is still going waits for it, and gets the same result", async () => {
    const s = replayStore<object>(nothing);
    const done = s.begin(KEY, URL_A)!;
    let got: object | null | undefined;
    const waiting = s.find(KEY, URL_A).then((b) => { got = b; });
    await new Promise((r) => setTimeout(r, 5));
    expect(got).toBeUndefined(); // still waiting: it was not sent on to payment
    done({ retrySafe: "no" });
    await waiting;
    expect(got).toEqual({ retrySafe: "no" });
  });
  it("refuses to start a second paid run for a key it already has", () => {
    const s = replayStore<object>(nothing);
    expect(s.begin(KEY, URL_A)).toBeTypeOf("function");
    expect(s.begin(KEY, URL_A)).toBeNull();
    expect(s.begin(OTHER, URL_A)).toBeTypeOf("function");
  });
  it("a failed run frees the key: nothing is replayed and the customer can try again", async () => {
    const s = replayStore<object>(nothing);
    s.begin(KEY, URL_A)!(null);
    expect(await s.find(KEY, URL_A)).toBeNull();
    expect(s.begin(KEY, URL_A)).toBeTypeOf("function");
  });
  it("refuses a key that was used for another seller url", async () => {
    const s = replayStore<object>(nothing);
    s.begin(KEY, URL_A)!({ ok: 1 });
    await expect(s.find(KEY, URL_B)).rejects.toBeInstanceOf(KeyReused);
  });
  it("finds a result on the log when this process has never seen the key", async () => {
    const logged: PaidRun<object> = { url: URL_A, body: { retrySafe: "yes", hcs: { sequence: "41" } } };
    const s = replayStore<object>(async (h) => (h === keyHash(KEY) ? logged : null));
    expect(await s.find(KEY, URL_A)).toEqual(logged.body);
    await expect(s.find(KEY, URL_B)).rejects.toBeInstanceOf(KeyReused);
    expect(await s.find(OTHER, URL_A)).toBeNull();
  });
  it("does not guess when the log cannot be read: the error reaches the caller", async () => {
    const s = replayStore<object>(async () => { throw new Error("mirror node answered 503"); });
    await expect(s.find(KEY, URL_A)).rejects.toThrow("503");
  });
  it("forgets the oldest key in memory past its size, and then asks the log", async () => {
    const asked: string[] = [];
    const s = replayStore<object>(async (h) => { asked.push(h); return null; }, 2);
    for (const k of [KEY, OTHER, "a-third-key-of-16+chars"]) s.begin(k, URL_A)!({ k });
    expect(await s.find(OTHER, URL_A)).toEqual({ k: OTHER });
    expect(await s.find(KEY, URL_A)).toBeNull();
    expect(asked).toEqual([keyHash(KEY)]);
  });
});

describe("findLogged: the paid result on the HCS topic", () => {
  const msg = (seq: number, o: unknown) => ({ sequence_number: seq, message: Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64") });
  const test = (idem: string | undefined, seller = URL_A) => ({ kind: "seller_test", seller, retrySafe: "yes", ...(idem ? { idem } : {}) });
  const serve = (pages: Record<string, unknown>, asked: string[] = []) => (async (url: string) => { asked.push(url); return new Response(JSON.stringify(pages[url.replace("https://m", "")] ?? pages.first)); }) as unknown as typeof fetch;

  it("returns the test logged with this key hash, with where it is on the log", async () => {
    const asked: string[] = [];
    const f = serve({ first: { messages: [msg(9, test(keyHash(OTHER))), msg(8, test(keyHash(KEY))), msg(7, test(undefined))], links: { next: null } } }, asked);
    expect(await findLogged("https://m", "0.0.5", keyHash(KEY), 1_700_000_000_900, f)).toEqual({ url: URL_A, body: { ...test(keyHash(KEY)), hcs: { topicId: "0.0.5", sequence: "8" } } });
    expect(asked[0]).toContain("/api/v1/topics/0.0.5/messages?");
    expect(asked[0]).toContain("timestamp=gte:1700000000");
  });
  it("reads every page", async () => {
    const f = serve({ first: { messages: [msg(9, test(undefined))], links: { next: "/p2" } }, "/p2": { messages: [msg(3, test(keyHash(KEY), URL_B))], links: { next: null } } });
    expect((await findLogged("https://m", "0.0.5", keyHash(KEY), 0, f))?.url).toBe(URL_B);
  });
  it("skips entries that are not paid tests: other kinds, broken text, a hash in the wrong field", async () => {
    const f = serve({ first: { messages: [msg(5, "not json"), msg(4, { kind: "ens_published", idem: keyHash(KEY), seller: URL_A }), msg(3, { kind: "seller_test", note: keyHash(KEY), seller: URL_A }), msg(2, "null")], links: { next: null } } });
    expect(await findLogged("https://m", "0.0.5", keyHash(KEY), 0, f)).toBeNull();
  });
  it("fails when the mirror node does not answer properly, so not found is never a guess", async () => {
    const f = (async () => new Response("no", { status: 502 })) as unknown as typeof fetch;
    await expect(findLogged("https://m", "0.0.5", keyHash(KEY), 0, f)).rejects.toThrow("502");
  });
  it("fails when there is more than it will search", async () => {
    const f = (async () => new Response(JSON.stringify({ messages: [], links: { next: "/more" } }))) as unknown as typeof fetch;
    await expect(findLogged("https://m", "0.0.5", keyHash(KEY), 0, f)).rejects.toThrow("too many");
  });
});

describe("the id inside a payment (x402 payment-identifier extension)", () => {
  const ID = "pay_7d5d747be160e280504c099d984bcfe0";
  const payment = (extensions?: unknown) => Buffer.from(JSON.stringify({ x402Version: 2, payload: { transaction: "AAAA" }, ...(extensions !== undefined ? { extensions } : {}) })).toString("base64");
  const withId = (id: unknown) => payment({ [PAYMENT_IDENTIFIER]: { ...paymentIdentifierDeclaration, info: { required: false, id } } });

  it("reads the id a client added to what we declared", () => expect(paymentIdOf(withId(ID))).toBe(ID));
  it("no payment, no extension or no id means no key", () => {
    expect(paymentIdOf(undefined)).toBeNull();
    expect(paymentIdOf(payment())).toBeNull();
    expect(paymentIdOf(payment({ bazaar: {} }))).toBeNull();
    expect(paymentIdOf(payment({ [PAYMENT_IDENTIFIER]: paymentIdentifierDeclaration }))).toBeNull();
    expect(paymentIdOf(payment({ [PAYMENT_IDENTIFIER]: null }))).toBeNull();
  });
  it("a payment that cannot be read is left to the payment check", () => { expect(paymentIdOf("%%%not base64 json")).toBeNull(); expect(paymentIdOf(Buffer.from("null").toString("base64"))).toBeNull(); });
  it.each(["short", "has a space in the id 1", "x".repeat(129), "semi;colon-in-the-id-01", 1234567890123456, { a: 1 }])("refuses the id %j before anything is charged", (id) => expect(() => paymentIdOf(withId(id))).toThrow("16 to 128"));
  it("what we declare is the extension's own shape: optional, with its schema", () => {
    expect(paymentIdentifierDeclaration.info).toEqual({ required: false });
    expect(paymentIdentifierDeclaration.schema.properties.id).toEqual({ type: "string", minLength: 16, maxLength: 128, pattern: "^[a-zA-Z0-9_-]+$" });
  });

  it("the header is the key when both are sent", () => expect(requestKeyOf(KEY, withId(ID))).toBe(KEY));
  it("the payment id is the key when there is no header", () => expect(requestKeyOf(undefined, withId(ID))).toBe(ID));
  it("neither means no key", () => expect(requestKeyOf(undefined, payment())).toBeNull());
  it("a bad header is refused even when the payment id is good", () => expect(() => requestKeyOf("short", withId(ID))).toThrow());
  it("a retry that carries the same id in a fresh payment finds the first paid result", async () => {
    const s = replayStore<{ n: number }>(async () => null), first = withId(ID), fresh = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(first, "base64").toString("utf8")), payload: { transaction: "BBBB" } })).toString("base64");
    const k1 = requestKeyOf(undefined, first)!, k2 = requestKeyOf(undefined, fresh)!;
    s.begin(k1, URL_A)!({ n: 1 });
    expect(await s.find(k2, URL_A)).toEqual({ n: 1 });
    await expect(s.find(k2, URL_B)).rejects.toBeInstanceOf(KeyReused); // one id, one seller url
  });
});
