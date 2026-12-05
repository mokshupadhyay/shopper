// Shopper's public service. One paid endpoint and two public fixture sellers.
//   GET /test?url=<seller url>   paid (x402, HBAR): Shopper buys from that seller, runs the retry test, logs the
//                                result to HCS and returns it. This fee is Shopper's income.
//   GET /fixture/<mode>/quote    FIXTURE sellers run by us (charges-again, retry-safe). 0.01 HBAR. Spend, not income.
import express, { type Express, type Request } from "express";
import { paymentMiddleware, x402ResourceServer } from "@x402/express";
import { Transaction, mirrorNodeUrlForNetwork } from "@x402/hedera";
import { ExactHederaScheme } from "@x402/hedera/exact/server";
import ensConfig from "../ens.json" with { type: "json" };
import { badgeSvg } from "./badge.js";
import { createBuyer, type Ledger } from "./buyer.js";
import { agentRecords } from "./agent-profile.js";
import { publicClient, publishResult, readSeller, sellerLabel, type EnsConfig } from "./ens.js";
import { env } from "./env.js";
import { localFacilitator } from "./facilitator.js";
import { mirrorFetcher } from "./guard.js";
import { logToTopic } from "./hcs.js";
import { nameView, parseLabels, type NameView } from "./names.js";
import type { SellerRecord } from "./policy.js";
import { parseQuote, probeSeller, type Quote } from "./probe.js";
import { KeyReused, PAYMENT_IDENTIFIER, findLogged, keyHash, paymentIdOf, paymentIdentifierDeclaration, replayStore, requestKeyOf } from "./replay.js";
import { hederaGate } from "./spend.js";

const RESULT_TTL_MS = 24 * 60 * 60 * 1000; // how long a result stands, on ENS and on the badge
const ENS_PUBLISH_LIMIT_MS = 90_000; // longest a paid request waits for the name update; the function limit is 180 s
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

/**
 * Can Shopper afford to test this seller? Checked before the customer is asked to pay, so nobody pays 1 HBAR
 * for a test that would stop at the seller's price. `caps` maps an asset id to the most Shopper pays per call.
 */
export function checkSellerQuote(status: number, quote: Quote | null, network: string, caps: Record<string, string>): void {
  if (status !== 402) throw new Error(`seller answered ${status} without asking for payment; an x402 seller should answer 402`);
  if (!quote) throw new Error("seller's 402 has no readable PAYMENT-REQUIRED header (x402 v2)");
  if (quote.network !== network) throw new Error(`seller does not offer ${network}`);
  const cap = caps[quote.asset];
  if (cap === undefined) throw new Error(`seller charges in asset ${quote.asset}, which Shopper does not pay in`);
  if (!/^\d+$/.test(quote.amount) || BigInt(quote.amount) > BigInt(cap)) throw new Error(`seller's price (${quote.amount} of ${quote.asset}) is above Shopper's limit per call (${cap})`);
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
  const mirror = mirrorNodeUrlForNetwork(env.network), dailyLimits = env.dailyLimits();
  // The agent's daily limit. Its total is read from Hedera, so every instance of this service sees the same number.
  const gate = hederaGate(mirror, agent.id, dailyLimits, env.ownAccounts());
  // A new buyer for every test. A buyer remembers the payment it is making, so two tests running at the same time
  // on one buyer could report each other's transaction ids. The daily limit is shared: every buyer uses the same gate.
  const newBuyer = () => createBuyer({ accountId: agent.id, privateKey: agent.key, network: env.network, ledger: memoryLedger(), salt: "service", maxTinybarsPerPayment: MAX_SELLER_PRICE_TINYBARS, extraAssets: env.extraAssets, daily: gate });
  const fetchTx = mirrorFetcher(mirror);
  const hbar = (amount: string, payTo: string, description: string) => ({ accepts: [{ scheme: "exact" as const, network, payTo, price: { amount, asset: "0.0.0" } }], description });

  const app = express();
  app.get("/", (_req, res) => res.json({
    name: "Shopper", what: "Pays an x402 seller as a real customer, repeats the request, and records on Hedera whether the retry was charged twice.",
    test: { method: "GET", path: "/test?url=<your x402 seller url>", priceTinybars: env.testFeeTinybars, asset: "HBAR", network: env.network, payTo: agent.id,
      retry: "Send an Idempotency-Key header (16 to 200 characters, for example a UUID), or an id inside the payment as the x402 payment-identifier extension describes. A repeat with the same key or id gets the first paid result back and is not charged again." },
    fixtures: ["/fixture/charges-again/quote", "/fixture/retry-safe/quote"], demo: "GET /demo?seller=charges-again|retry-safe (free: runs the test on our own fixture seller)", limits: "GET /limits (free: what the agent may spend and has spent in the last 24 hours)", agent: "GET /agent (free: Shopper's own ENS records, read from Sepolia)", names: "GET /names?labels=a,b (free: what a buyer would read from those seller names on Sepolia right now, and its decision)", hcsTopic: env.topicId ?? null,
  }));
  // A badge for a seller's README, drawn from the latest logged test of that seller. Free.
  app.get("/badge", async (req, res) => {
    const seller = typeof req.query.seller === "string" ? req.query.seller : "";
    let latest: { retrySafe: "yes" | "no" | "unknown"; testedAt: string } | null = null;
    try {
      let next: string | null = `/api/v1/topics/${env.topicId}/messages?limit=100&order=desc`;
      for (let page = 0; next && !latest && page < 5; page++) {
        const j = (await (await fetch(mirrorNodeUrlForNetwork(env.network) + next)).json()) as { messages?: { message: string }[]; links?: { next?: string | null } };
        for (const m of j.messages ?? []) {
          try { const t = JSON.parse(Buffer.from(m.message, "base64").toString("utf8")); if (t.kind === "seller_test" && t.seller === seller) { latest = t; break; } } catch { /* not ours */ }
        }
        next = j.links?.next ?? null;
      }
    } catch { /* mirror node unreachable: fall through to "unknown" */ }
    const expired = latest ? Date.now() - Date.parse(latest.testedAt) > RESULT_TTL_MS : false;
    res.set("content-type", "image/svg+xml").set("cache-control", "public, max-age=300")
      .send(badgeSvg(latest ? { retrySafe: latest.retrySafe, testedAt: latest.testedAt, expired } : { retrySafe: "unknown", testedAt: "" }));
  });

  // Shopper's own ENS name: the ENSIP-26 records that say what this agent is and where to reach it, read from Sepolia.
  // Free. Kept for a minute, so page loads on the board do not each go to the RPC.
  let agentName: { at: number; body: object } | null = null;
  app.get("/agent", async (_req, res) => {
    res.set("access-control-allow-origin", "*");
    try {
      if (!agentName || Date.now() - agentName.at > 60_000) {
        const cfg = ensConfig as EnsConfig, pub = publicClient(), keys = Object.keys(agentRecords(cfg.parent, env.topicId ?? ""));
        const values = await Promise.all(keys.map((key) => pub.getEnsText({ name: cfg.parent, key })));
        agentName = { at: Date.now(), body: { name: cfg.parent, chain: "sepolia", registry: cfg.registry, resolver: cfg.resolver, records: Object.fromEntries(keys.map((k, i) => [k, values[i] ?? null])), readAt: new Date().toISOString() } };
      }
      res.json(agentName.body);
    } catch (e) { res.status(503).json({ error: "could not read the name from Sepolia", detail: (e as Error).message.slice(0, 200) }); }
  });

  // What a buyer would read from seller names right now, taken from the ENSv2 registry on Sepolia, not from our log.
  // The buyer's answer is the buyer's own `decide`. Free. Kept for a minute per name, a few names read at a time, so a
  // page load does not flood the public RPC.
  const nameCache = new Map<string, { at: number; record: SellerRecord | null }>(); // the raw chain read; the state is worked out fresh each time
  app.get("/names", async (req, res) => {
    res.set("access-control-allow-origin", "*");
    let labels: string[];
    try { labels = parseLabels(req.query.labels); } catch (e) { res.status(400).json({ error: (e as Error).message }); return; }
    try {
      const cfg = ensConfig as EnsConfig, names: NameView[] = [];
      for (let i = 0; i < labels.length; i += 4) {
        names.push(...await Promise.all(labels.slice(i, i + 4).map(async (label) => {
          const hit = nameCache.get(label);
          let record: SellerRecord | null;
          if (hit && Date.now() - hit.at < 60_000) record = hit.record;
          else {
            record = await readSeller(cfg, label);
            if (nameCache.size > 300) nameCache.clear();
            nameCache.set(label, { at: Date.now(), record });
          }
          return nameView(label, cfg.parent, record, new Date());
        })));
      }
      res.json({ parent: cfg.parent, chain: "sepolia", registry: cfg.registry, readAt: new Date().toISOString(), names });
    } catch (e) { res.status(503).json({ error: "could not read the names from Sepolia", detail: (e as Error).message.slice(0, 200) }); }
  });

  app.get("/health", (_req, res) => res.json({ ok: true, fixture: true })); // fixture: true = sellers under /fixture are ours

  // Free live demo for the board: the same test, run against one of our own fixture sellers, so anyone can watch it work
  // without a wallet. Nobody pays a fee and the seller price goes from the agent to our own fixture account, so a run
  // costs only network fees. One run at a time.
  let demoBusyUntil = 0;
  app.get("/demo", async (req, res) => {
    res.set("access-control-allow-origin", "*");
    const which = req.query.seller === "retry-safe" ? "retry-safe" : "charges-again";
    if (Date.now() < demoBusyUntil) return void res.status(429).json({ error: "a demo test is already running; try again in a minute" });
    demoBusyUntil = Date.now() + 60_000;
    try {
      const host = req.get("host") ?? "";
      const self = `${/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https"}://${host}`;
      const result = await probeSeller(`${self}/fixture/${which}/quote`, { buyer: newBuyer(), fetchTx, network: env.network });
      // fixture + ownRequest keep a demo run out of every "outside" number on the board.
      const record = { kind: "seller_test", fixture: true, demo: true, requestedBy: null, ownRequest: true, feeTinybars: "0", ...result };
      const logged = env.topicId ? await logToTopic(env.topicId, record) : null;
      res.json({ ...record, hcs: logged && { topicId: env.topicId, sequence: logged.sequence } });
    } catch (e) {
      demoBusyUntil = 0;
      res.status(502).json({ error: "the demo test could not be completed", detail: (e as Error).message.slice(0, 300) });
    }
  });

  // retry-safe fixture: a repeated Idempotency-Key is served from the first paid result, before any payment is asked for.
  const served = new Map<string, unknown>();
  // The fixture takes any header key, or the id inside the payment. An id it cannot use is treated as no key.
  const fixtureKey = (req: Request) => { try { return req.header("idempotency-key") || paymentIdOf(req.header("payment-signature")); } catch { return null; } };
  app.get("/fixture/retry-safe/quote", (req, res, next) => {
    const key = fixtureKey(req);
    if (key && served.has(key)) return void res.set("x-fixture-replayed", "1").json(served.get(key));
    next();
  });

  // Reject a bad seller url before asking for money, so nobody pays for a test that cannot run.
  const caps: Record<string, string> = { "0.0.0": MAX_SELLER_PRICE_TINYBARS, ...Object.fromEntries(env.extraAssets.map((a) => [a.asset, a.maxAmountPerPayment])) };
  // What the agent may spend and what it has spent, read live from Hedera. Free.
  app.get("/limits", async (_req, res) => {
    try {
      res.json({ account: agent.id, units: "smallest unit of each asset (tinybars for 0.0.0)", perPayment: caps, perDay: await Promise.all(Object.keys(dailyLimits).map((a) => gate.status(a))),
        source: "Hedera mirror node, last 24 hours; money sent to our own accounts is not counted" });
    } catch (e) { res.status(503).json({ error: "could not read the agent's spending from Hedera", detail: (e as Error).message.slice(0, 200) }); }
  });

  // Shopper's own paid endpoint passes its own retry test. A request that repeats an Idempotency-Key is answered here
  // with the first paid result, before any payment is asked for (see replay.ts).
  const replay = replayStore<object>(async (hash) => (env.topicId ? findLogged(mirror, env.topicId, hash, Date.now() - RESULT_TTL_MS) : null));
  app.get("/test", async (req, res, next) => {
    let key: string | null, target: URL;
    try {
      key = requestKeyOf(req.header("idempotency-key"), req.header("payment-signature"));
      if (!key) return void next();
      target = checkSellerUrl(req.query.url, o.allowLocalSellers);
    } catch (e) { return void res.status(400).json({ error: (e as Error).message }); }
    try {
      const first = await replay.find(key, target.toString());
      if (!first) return void next();
      res.set("x-shopper-replayed", "1").json({ ...first, replayed: true });
    } catch (e) {
      if (e instanceof KeyReused) return void res.status(422).json({ error: e.message });
      // Not knowing whether this key was already paid for is a reason to refuse, not to charge.
      res.status(503).json({ error: `Shopper could not check whether this request was already paid for, and you have not been charged. ${(e as Error).message.slice(0, 200)}` });
    }
  });

  app.get("/test", async (req, res, next) => {
    try {
      const target = checkSellerUrl(req.query.url, o.allowLocalSellers);
      const unpaid = await fetch(target, { signal: AbortSignal.timeout(15_000) }).catch(() => { throw new Error("seller did not answer within 15 s"); });
      const quote = parseQuote(unpaid.headers.get("payment-required"), env.network);
      checkSellerQuote(unpaid.status, quote, env.network, caps);
      // A test can pay the seller twice. Both must fit under today's limit before the customer is asked to pay.
      const why = quote && await gate.refuse(quote.asset, String(BigInt(quote.amount) * 2n));
      if (why) return void res.status(503).json({ error: `Shopper cannot run this test right now, and you have not been charged. ${why}` });
      next();
    } catch (e) { res.status(400).json({ error: (e as Error).message }); }
  });

  // Declared only on the two routes that honour it: there, a repeat with the same key or the same payment id is not charged again.
  const retrySafe = { extensions: { [PAYMENT_IDENTIFIER]: paymentIdentifierDeclaration } };
  app.use(paymentMiddleware({
    "GET /test": { ...hbar(env.testFeeTinybars, agent.id, "One Shopper seller test: paid purchase plus retry test, result logged to HCS"), ...retrySafe },
    "GET /fixture/charges-again/quote": hbar(env.priceTinybars, fixturePayTo, "Fixture seller: charges every payment"),
    "GET /fixture/retry-safe/quote": { ...hbar(env.priceTinybars, fixturePayTo, "Fixture seller: honours the idempotency key"), ...retrySafe },
  }, server));

  const quote = (req: Request) => ({ symbol: String(req.query.symbol ?? "HBAR"), price: 0.1234, servedAt: new Date().toISOString(), fixture: true });
  app.get("/fixture/charges-again/quote", (req, res) => res.json(quote(req)));
  app.get("/fixture/retry-safe/quote", (req, res) => {
    const body = quote(req), key = fixtureKey(req);
    if (key) served.set(key, body);
    res.json(body);
  });

  app.get("/test", async (req, res) => {
    let target: URL, key: string | null;
    try { target = checkSellerUrl(req.query.url, o.allowLocalSellers); key = requestKeyOf(req.header("idempotency-key"), req.header("payment-signature")); } catch (e) { return void res.status(400).json({ error: (e as Error).message }); }
    // The key was checked by the handler above. Two paid requests with one key can still arrive together: only the
    // first runs. The other gets an error status, and the payment middleware does not settle a payment after one.
    const done = key ? replay.begin(key, target.toString()) : undefined;
    if (done === null) return void res.status(409).json({ error: "a paid request with this Idempotency-Key (or payment id) is already running or has finished. You have not been charged again. Repeat the request to get its result." });
    let body: object | null = null;
    try {
      const result = await probeSeller(target.toString(), { buyer: newBuyer(), fetchTx, network: env.network });
      const self = `${req.protocol}://${req.get("host")}`;
      const fixture = target.toString().startsWith(`${self}/fixture/`) || target.pathname.startsWith("/fixture/") && target.host === req.get("host");
      // A test bought from one of our own accounts is a self-test: it is marked so it is never read as income.
      const requestedBy = payerOf(req);
      const own = (process.env.OWN_ACCOUNT_IDS ?? process.env.BUYER_ACCOUNT_ID ?? "").split(",").map((x) => x.trim()).filter(Boolean);
      const record = { kind: "seller_test", fixture, requestedBy, ownRequest: requestedBy !== null && own.includes(requestedBy), feeTinybars: env.testFeeTinybars, ...(key ? { idem: keyHash(key) } : {}), ...result };
      const logged = env.topicId ? await logToTopic(env.topicId, record) : null;
      // The result also becomes an expiring ENSv2 name. A failure here must not lose a test the customer paid for.
      let ens: { name: string; expiresAt: string } | { error: string } | null = null;
      if (!fixture && process.env.ENS_PRIVATE_KEY && logged && env.topicId) {
        const topicId = env.topicId, hcsRef = `${topicId}#${logged.sequence}`;
        const publish = (async () => {
          const out = await publishResult(ensConfig as EnsConfig, sellerLabel(result.seller), { retrySafe: result.retrySafe, delivered: result.delivered, testedAt: result.testedAt, seller: result.seller, hcs: hcsRef }, new Date(Date.now() + RESULT_TTL_MS));
          await logToTopic(topicId, { kind: "ens_published", seller: result.seller, name: out.name, expiresAt: out.expiresAt, test: hcsRef, txs: out.txs });
          return { name: out.name, expiresAt: out.expiresAt };
        })();
        publish.catch(() => { /* reported below, or already answered */ });
        // The name update gets a time limit, so a slow Sepolia cannot run the request out of time after the customer has paid.
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          ens = await Promise.race([publish, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error("the ENS name update did not finish in time; the test result is logged")), ENS_PUBLISH_LIMIT_MS); })]);
        } catch (e) { ens = { error: (e as Error).message.slice(0, 200) }; } finally { clearTimeout(timer); }
      }
      body = { ...record, hcs: logged && { topicId: env.topicId, sequence: logged.sequence }, ens };
      res.json(body);
    } catch (e) {
      // The payment middleware does not settle a payment after an error status, so a failed test is not charged.
      res.status(502).json({ error: "the test could not be completed, and you have not been charged", detail: (e as Error).message.slice(0, 300) });
    } finally { done?.(body); } // a failed run frees the key
  });
  return app;
}
