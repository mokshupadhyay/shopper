// Usage: npm run probe -- <seller url> [--post '<json body>']
// Tests one x402 seller with real testnet payments and logs the result to HCS.
import { mirrorNodeUrlForNetwork } from "@x402/hedera";
import ensConfig from "../ens.json" with { type: "json" };
import { createBuyer, fileLedger } from "./buyer.js";
import { env } from "./env.js";
import { mirrorFetcher } from "./guard.js";
import { logToTopic } from "./hcs.js";
import { publishResult, sellerLabel, type EnsConfig } from "./ens.js";
import { probeSeller } from "./probe.js";
import { hederaGate } from "./spend.js";

const url = process.argv[2];
if (!url) throw new Error("usage: npm run probe -- <seller url> [--post '<json body>']");
const post = process.argv.indexOf("--post"), body = post > 0 ? process.argv[post + 1] : undefined;
if (body !== undefined) JSON.parse(body); // fail early on a typo, before any payment
const b = env.buyer();
const buyer = createBuyer({ accountId: b.id, privateKey: b.key, network: env.network, ledger: fileLedger(), salt: "probe", extraAssets: env.extraAssets,
  daily: hederaGate(mirrorNodeUrlForNetwork(env.network), b.id, env.dailyLimits(), env.ownAccounts()) });
const result = await probeSeller(url, { buyer, fetchTx: mirrorFetcher(mirrorNodeUrlForNetwork(env.network)), network: env.network }, body === undefined ? {} : { body });
console.log(JSON.stringify(result, null, 1));
// Our own fixture sellers say so on /health. That label travels with the result, so they are never shown as real sellers.
const fixture = await fetch(new URL("/health", url)).then((r) => r.json()).then((j: { fixture?: boolean }) => j.fixture === true).catch(() => false);
if (env.topicId) {
  const r = await logToTopic(env.topicId, { kind: "seller_test", fixture, ...result });
  console.log(`logged to HCS topic ${env.topicId} #${r.sequence}`);
  // Keep the seller's ENS name in step with its latest test, so a buyer never reads an out-of-date verdict.
  if (!fixture && process.env.ENS_PRIVATE_KEY) {
    const hcs = `${env.topicId}#${r.sequence}`;
    try {
      const out = await publishResult(ensConfig as EnsConfig, sellerLabel(result.seller), { retrySafe: result.retrySafe, delivered: result.delivered, testedAt: result.testedAt, seller: result.seller, hcs }, new Date(Date.now() + 24 * 60 * 60 * 1000));
      await logToTopic(env.topicId, { kind: "ens_published", seller: result.seller, name: out.name, expiresAt: out.expiresAt, test: hcs, txs: out.txs });
      console.log(`ENS ${out.name} updated: ${result.retrySafe}`);
    } catch (e) {
      // The test is already logged. Say how to finish the name, because a half-done update can leave it unregistered.
      console.error(`ENS update failed: ${(e as Error).message.slice(0, 200)}\nThe test is logged. To finish the name: npm run ens -- publish ${env.topicId} ${r.sequence}`);
      process.exitCode = 1;
    }
  }
}
