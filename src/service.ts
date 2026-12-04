// Shopper's public service. One paid endpoint and two public fixture sellers.
//   GET /test?url=<seller url>   paid (x402, HBAR): Shopper buys from that seller, runs the retry test, logs the
//                                result to HCS and returns it. This fee is Shopper's income.
//   GET /fixture/<mode>/quote    FIXTURE sellers run by us (charges-again, retry-safe). 0.01 HBAR. Spend, not income.
import express, { type Express, type Request } from "express";
import { paymentMiddleware, x402ResourceServer } from "@x402/express";
import { Transaction, mirrorNodeUrlForNetwork } from "@x402/hedera";
import { ExactHederaScheme } from "@x402/hedera/exact/server";
import { createBuyer, type Ledger } from "./buyer.js";
import { env } from "./env.js";
import { localFacilitator } from "./facilitator.js";
import { mirrorFetcher } from "./guard.js";
import { logToTopic } from "./hcs.js";
import { probeSeller } from "./probe.js";

const MAX_SELLER_PRICE_TINYBARS = "25000000"; // Shopper will not pay a seller more than 0.25 HBAR per call during a test
const memoryLedger = (): Ledger => { const m = new Map<string, string[]>(); return { get: (k) => m.get(k) ?? [], add: (k, t) => void m.set(k, [...(m.get(k) ?? []), t]) }; };

/** Only public http(s) sellers. Keeps the hosted agent from being pointed at private addresses. */
export function checkSellerUrl(raw: unknown, allowLocal = false): URL {
  if (typeof raw !== "string" || raw.length > 500) throw new Error("url is required");
  let u: URL;
  try { u = new URL(raw); } catch { throw new Error("url is not a valid URL"); }
  if (u.protocol !== "https:" && !(allowLocal && u.protocol === "http:")) throw new Error("url must be https");
  const h = u.hostname;
  const isPrivate = h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || h.includes(":");
  if (isPrivate && !allowLocal) throw new Error("url must be a public host");
  return u;
}

/** Who paid for this request: the account debited in the x402 payment the client sent. */
export function payerOf(req: Request): string | null {
  try {
    const header = req.header("payment-signature");
    if (!header) return null;
    const b64 = (JSON.parse(Buffer.from(header, "base64").toString("utf8")) as { payload?: { transaction?: string } }).payload?.transaction;
    if (!b64) return null;
    const tx = Transaction.fromBytes(Buffer.from(b64, "base64")) as unknown as { hbarTransfers?: Map<{ toString(): string }, { toTinybars(): { isNegative(): boolean } }> };
    for (const [account, amount] of tx.hbarTransfers ?? []) if (amount.toTinybars().isNegative()) return account.toString();
    return null;
  } catch { return null; }
}

export function createService(o: { allowLocalSellers?: boolean } = {}): Express {
  const network = env.network as `${string}:${string}`;
  const agent = env.buyer(), fee = env.agentFee(), fixturePayTo = env.sellerId();
  const server = new x402ResourceServer(localFacilitator(env.network, fee.id, fee.key)).register(network, new ExactHederaScheme());
  const buyer = createBuyer({ accountId: agent.id, privateKey: agent.key, network: env.network, ledger: memoryLedger(), salt: "service", maxTinybarsPerPayment: MAX_SELLER_PRICE_TINYBARS });
  const fetchTx = mirrorFetcher(mirrorNodeUrlForNetwork(env.network));
  const hbar = (amount: string, payTo: string, description: string) => ({ accepts: [{ scheme: "exact" as const, network, payTo, price: { amount, asset: "0.0.0" } }], description });

  const app = express();
  app.get("/", (_req, res) => res.json({
    name: "Shopper", what: "Pays an x402 seller as a real customer, repeats the request, and records on Hedera whether the retry was charged twice.",
    test: { method: "GET", path: "/test?url=<your x402 seller url>", priceTinybars: env.testFeeTinybars, asset: "HBAR", network: env.network, payTo: agent.id },
    fixtures: ["/fixture/charges-again/quote", "/fixture/retry-safe/quote"], hcsTopic: env.topicId ?? null,
  }));
  app.get("/health", (_req, res) => res.json({ ok: true, fixture: true })); // fixture: true = sellers under /fixture are ours

  // retry-safe fixture: a repeated Idempotency-Key is served from the first paid result, before any payment is asked for.
  const served = new Map<string, unknown>();
  app.get("/fixture/retry-safe/quote", (req, res, next) => {
    const key = req.header("idempotency-key");
    if (key && served.has(key)) return void res.set("x-fixture-replayed", "1").json(served.get(key));
    next();
  });

  // Reject a bad seller url before asking for money, so nobody pays for a test that cannot run.
  app.get("/test", (req, res, next) => {
    try { checkSellerUrl(req.query.url, o.allowLocalSellers); next(); } catch (e) { res.status(400).json({ error: (e as Error).message }); }
  });

  app.use(paymentMiddleware({
    "GET /test": hbar(env.testFeeTinybars, agent.id, "One Shopper seller test: paid purchase plus retry test, result logged to HCS"),
    "GET /fixture/charges-again/quote": hbar(env.priceTinybars, fixturePayTo, "Fixture seller: charges every payment"),
    "GET /fixture/retry-safe/quote": hbar(env.priceTinybars, fixturePayTo, "Fixture seller: honours the idempotency key"),
  }, server));

  const quote = (req: Request) => ({ symbol: String(req.query.symbol ?? "HBAR"), price: 0.1234, servedAt: new Date().toISOString(), fixture: true });
  app.get("/fixture/charges-again/quote", (req, res) => res.json(quote(req)));
  app.get("/fixture/retry-safe/quote", (req, res) => {
    const body = quote(req), key = req.header("idempotency-key");
    if (key) served.set(key, body);
    res.json(body);
  });

  app.get("/test", async (req, res) => {
    let target: URL;
    try { target = checkSellerUrl(req.query.url, o.allowLocalSellers); } catch (e) { return void res.status(400).json({ error: (e as Error).message }); }
    try {
      const result = await probeSeller(target.toString(), { buyer, fetchTx });
      const self = `${req.protocol}://${req.get("host")}`;
      const fixture = target.toString().startsWith(`${self}/fixture/`) || target.pathname.startsWith("/fixture/") && target.host === req.get("host");
      const record = { kind: "seller_test", fixture, requestedBy: payerOf(req), feeTinybars: env.testFeeTinybars, ...result };
      const logged = env.topicId ? await logToTopic(env.topicId, record) : null;
      res.json({ ...record, hcs: logged && { topicId: env.topicId, sequence: logged.sequence } });
    } catch (e) {
      // A failed test still costs the caller the fee, so say exactly what went wrong.
      res.status(502).json({ error: "the test could not be completed", detail: (e as Error).message.slice(0, 300) });
    }
  });
  return app;
}
