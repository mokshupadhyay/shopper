// FIXTURE SELLER. A test seller run by us, with a known behaviour, so the tests have a known right answer.
// Money paid to it is our own spend and is never counted as revenue.
//   SELLER_MODE=charges-again  every paid request is charged, even a retry of the same request (default)
//   SELLER_MODE=retry-safe     a retry carrying the same Idempotency-Key is served from the first paid result
import express from "express";
import { paymentMiddleware, x402ResourceServer } from "@x402/express";
import { ExactHederaScheme } from "@x402/hedera/exact/server";
import { env } from "./env.js";
import { localFacilitator } from "./facilitator.js";

const mode = process.env.SELLER_MODE === "retry-safe" ? "retry-safe" : "charges-again";
const fac = env.facilitator();
const server = new x402ResourceServer(localFacilitator(env.network, fac.id, fac.key)).register(
  env.network as `${string}:${string}`, new ExactHederaScheme(),
);

const app = express();
const served = new Map<string, unknown>(); // Idempotency-Key -> first paid result (memory only: this is a fixture)

app.get("/health", (_req, res) => res.json({ ok: true, fixture: true, mode }));

if (mode === "retry-safe") {
  app.use((req, res, next) => {
    const key = req.header("idempotency-key");
    if (key && served.has(key)) return void res.set("x-fixture-replayed", "1").json(served.get(key));
    next();
  });
}

app.use(paymentMiddleware({
  "GET /quote": {
    accepts: [{ scheme: "exact", network: env.network as `${string}:${string}`, payTo: env.sellerId(), price: { amount: env.priceTinybars, asset: "0.0.0" } }],
    description: "Fixture: one paid quote",
  },
}, server));

app.get("/quote", (req, res) => {
  const body = { symbol: String(req.query.symbol ?? "HBAR"), price: 0.1234, servedAt: new Date().toISOString(), fixture: true };
  const key = req.header("idempotency-key");
  if (key) served.set(key, body);
  res.json(body);
});

app.listen(env.sellerPort, () => console.log(`fixture seller (${mode}) on :${env.sellerPort}, paid to ${env.sellerId()}`));
