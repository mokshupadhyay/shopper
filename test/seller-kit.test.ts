import { describe, expect, it } from "vitest";
import type { NextFunction, Request, Response } from "express";
import { idempotent, paidOnce } from "../src/seller-kit.js";

type Middleware = (req: Request, res: Response, next: NextFunction) => void;

function mockReq(over: { method?: string; url?: string; headers?: Record<string, string> } = {}): Request {
  const headers = new Map(Object.entries(over.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    method: over.method ?? "GET",
    url: over.url ?? "/quote",
    originalUrl: over.url ?? "/quote",
    header: (name: string) => headers.get(name.toLowerCase()),
  } as unknown as Request;
}

function mockRes() {
  const headers: Record<string, string> = {};
  let body: unknown;
  const onFinish: (() => void)[] = [];
  const res = {
    once(event: string, fn: () => void) {
      if (event === "finish") onFinish.push(fn);
      return res;
    },
    statusCode: 200,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    set(name: string, value: string) {
      headers[name.toLowerCase()] = value;
      return res;
    },
    get(name: string) {
      return headers[name.toLowerCase()];
    },
    json(value: unknown) {
      res.set("content-type", "application/json; charset=utf-8");
      return res.send(JSON.stringify(value));
    },
    send(value?: unknown) {
      body = value;
      return res;
    },
  };
  // Express emits "finish" once the response has gone out; the fake does it on request.
  return { res: res as unknown as Response, headers, body: () => body, finish: () => onFinish.splice(0).forEach((fn) => fn()) };
}

function run(middleware: Middleware, req: Request, res: Response): boolean {
  let nextCalled = false;
  middleware(req, res, () => {
    nextCalled = true;
  });
  return nextCalled;
}

// One first call: middleware passes through, then the route answers.
function firstCall(mw: Middleware, req: Request, status = 200, payload: unknown = { ok: true }) {
  const out = mockRes();
  const next = run(mw, req, out.res);
  out.res.status(status).json(payload);
  out.finish();
  return { ...out, next };
}

describe("idempotent: passing through", () => {
  it("does nothing without an Idempotency-Key header", () => {
    const mw = idempotent();
    const out = mockRes();
    expect(run(mw, mockReq(), out.res)).toBe(true);
    expect(out.headers["idempotent-replay"]).toBeUndefined();
  });
});

describe("idempotent: storing and replaying", () => {
  it("stores a first 2xx answer and replays it without calling next", () => {
    const mw = idempotent({ now: () => 1000 });
    const req = mockReq({ headers: { "Idempotency-Key": "k1" } });
    const first = firstCall(mw, req);
    expect(first.next).toBe(true);

    const second = mockRes();
    const next = run(mw, req, second.res);
    expect(next).toBe(false);
    expect(second.res.statusCode).toBe(200);
    expect(second.headers["idempotent-replay"]).toBe("true");
    expect(second.headers["content-type"]).toContain("application/json");
    expect(second.body()).toBe('{"ok":true}');
  });

  it("does not replay a different key", () => {
    const mw = idempotent();
    firstCall(mw, mockReq({ headers: { "Idempotency-Key": "a" } }));

    const other = mockRes();
    expect(run(mw, mockReq({ headers: { "Idempotency-Key": "b" } }), other.res)).toBe(true);
    expect(other.headers["idempotent-replay"]).toBeUndefined();
  });

  it("does not replay the same key on a different path", () => {
    const mw = idempotent();
    firstCall(mw, mockReq({ url: "/quote", headers: { "Idempotency-Key": "k" } }));

    const other = mockRes();
    expect(run(mw, mockReq({ url: "/other", headers: { "Idempotency-Key": "k" } }), other.res)).toBe(true);
  });

  it("does not replay the same key on a different query string", () => {
    const mw = idempotent();
    firstCall(mw, mockReq({ url: "/quote?symbol=HBAR", headers: { "Idempotency-Key": "k" } }));

    const other = mockRes();
    expect(run(mw, mockReq({ url: "/quote?symbol=ETH", headers: { "Idempotency-Key": "k" } }), other.res)).toBe(true);
  });
});

describe("idempotent: what is never stored", () => {
  it("does not store a 402 payment challenge", () => {
    const mw = idempotent();
    const req = mockReq({ headers: { "Idempotency-Key": "pay" } });
    firstCall(mw, req, 402, { error: "payment required" });

    const second = mockRes();
    expect(run(mw, req, second.res)).toBe(true);
    expect(second.headers["idempotent-replay"]).toBeUndefined();
  });

  it("does not store an error response", () => {
    const mw = idempotent();
    const req = mockReq({ headers: { "Idempotency-Key": "boom" } });
    firstCall(mw, req, 500, { error: "oops" });

    const second = mockRes();
    expect(run(mw, req, second.res)).toBe(true);
    expect(second.headers["idempotent-replay"]).toBeUndefined();
  });
});

describe("idempotent: age and size", () => {
  it("does not replay an entry older than ttlMs", () => {
    let clock = 0;
    const mw = idempotent({ ttlMs: 1000, now: () => clock });
    const req = mockReq({ headers: { "Idempotency-Key": "old" } });
    firstCall(mw, req);

    clock = 1001; // one millisecond past the TTL
    const second = mockRes();
    expect(run(mw, req, second.res)).toBe(true);
    expect(second.headers["idempotent-replay"]).toBeUndefined();
  });

  it("still replays inside the TTL", () => {
    let clock = 0;
    const mw = idempotent({ ttlMs: 1000, now: () => clock });
    const req = mockReq({ headers: { "Idempotency-Key": "fresh" } });
    firstCall(mw, req);

    clock = 1000; // exactly at the TTL: not older than it
    const second = mockRes();
    expect(run(mw, req, second.res)).toBe(false);
    expect(second.headers["idempotent-replay"]).toBe("true");
  });

  it("drops the oldest entry when maxEntries is reached", () => {
    const mw = idempotent({ maxEntries: 2 });
    firstCall(mw, mockReq({ headers: { "Idempotency-Key": "one" } }));
    firstCall(mw, mockReq({ headers: { "Idempotency-Key": "two" } }));
    firstCall(mw, mockReq({ headers: { "Idempotency-Key": "three" } })); // evicts "one"

    const dropped = mockRes();
    expect(run(mw, mockReq({ headers: { "Idempotency-Key": "one" } }), dropped.res)).toBe(true);

    const kept = mockRes();
    expect(run(mw, mockReq({ headers: { "Idempotency-Key": "three" } }), kept.res)).toBe(false);
    expect(kept.headers["idempotent-replay"]).toBe("true");
  });

  it("does not store an answer that a later middleware turned into a 402 (settlement failed)", () => {
    const mw = idempotent();
    const req = mockReq({ headers: { "Idempotency-Key": "settle-fails" } });
    const out = mockRes();
    run(mw, req, out.res);
    out.res.status(200).json({ ok: true }); // the route answers
    out.res.status(402); // the payment middleware replaces it after settlement fails
    out.finish();
    const again = mockRes();
    expect(run(mw, req, again.res)).toBe(true); // not replayed: the route runs again
    expect(again.headers["idempotent-replay"]).toBeUndefined();
  });
});

describe("paidOnce: no answers stored", () => {
  // A fake payment step: counts charges, then lets the route run.
  function setup(opts?: Parameters<typeof paidOnce>[1]) {
    let charges = 0;
    const mw = paidOnce((_req, _res, next) => { charges += 1; next(); }, opts);
    const call = (headers: Record<string, string>, body?: unknown, status = 200) => {
      const req = Object.assign(mockReq({ method: "POST", url: "/v1/chat", headers }), { body });
      const out = mockRes();
      const ran = run(mw, req, out.res);
      out.res.status(status).json({ answer: Math.random() });
      out.finish();
      return { ran, replay: out.headers["idempotent-replay"] };
    };
    return { call, charges: () => charges };
  }
  const k = { "Idempotency-Key": "abc" };

  it("charges once, then re-runs the route without charging", () => {
    const s = setup();
    expect(s.call(k, { q: 1 })).toEqual({ ran: true, replay: undefined });
    expect(s.call(k, { q: 1 })).toEqual({ ran: true, replay: "true" });
    expect(s.charges()).toBe(1);
  });
  it("allows only one free re-run by default", () => { const s = setup(); s.call(k, { q: 1 }); s.call(k, { q: 1 }); s.call(k, { q: 1 }); expect(s.charges()).toBe(2); });
  it("a different body with the same key is charged", () => { const s = setup(); s.call(k, { q: 1 }); s.call(k, { q: 2 }); expect(s.charges()).toBe(2); });
  it("a request without a key is always charged", () => { const s = setup(); s.call({}, { q: 1 }); s.call({}, { q: 1 }); expect(s.charges()).toBe(2); });
  it("a payment that did not go through is not remembered", () => { const s = setup(); s.call(k, { q: 1 }, 402); s.call(k, { q: 1 }); expect(s.charges()).toBe(2); });
  it("forgets after the ttl", () => { let t = 0; const s = setup({ ttlMs: 1000, now: () => t }); s.call(k, { q: 1 }); t = 2000; s.call(k, { q: 1 }); expect(s.charges()).toBe(2); });
});
