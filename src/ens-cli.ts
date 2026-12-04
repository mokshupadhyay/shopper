// ENS commands:
//   npm run ens -- check <label>                 read-only: availability, price and minimum duration of <label>.eth
//   npm run ens -- setup <label>                 one-time: own resolver + registry + <label>.eth (writes ens.json)
//   npm run ens -- publish <topicId> <seq> [hrs] publish a logged seller test as an expiring subname (default 24 h)
//   npm run ens -- revoke <sellerLabel>          revoke a published result
//   npm run ens -- read <sellerLabel>            what a buyer sees, and whether it would pay
//   npm run ens -- profile                       write the agent's own records (ENSIP-26) on the parent name, then read them back
//   npm run ens -- buy <seller url>              a buyer that resolves the seller's name first and pays only if allowed
import { parseAbi } from "viem";
import { ENSV2, loadConfig, publicClient, publishResult, readSeller, revokeResult, sellerLabel, setParentRecords, setupParent } from "./ens.js";
import { createBuyer } from "./buyer.js";
import { env } from "./env.js";
import { logToTopic } from "./hcs.js";
import { decide } from "./policy.js";
import { loadTest } from "./report-cli.js";
import { agentRecords } from "./agent-profile.js";
import { mirrorNodeUrlForNetwork } from "@x402/hedera";
import { hederaGate } from "./spend.js";

const [cmd, a, b, c] = process.argv.slice(2);
const config = () => { const x = loadConfig(); if (!x) throw new Error("no ens.json; run setup first"); return x; };

if (cmd === "check" && a) {
  const abi = parseAbi(["function isAvailable(string) view returns (bool)", "function MIN_REGISTER_DURATION() view returns (uint64)", "function getRegisterPrice(string,uint64,address) view returns (uint256 base, uint256 premium)"]);
  const pub = publicClient(), address = ENSV2.ethRegistrar;
  const min = await pub.readContract({ address, abi, functionName: "MIN_REGISTER_DURATION" });
  const [base, premium] = await pub.readContract({ address, abi, functionName: "getRegisterPrice", args: [a, min, ENSV2.mockUsdc] });
  console.log({ name: `${a}.eth`, available: await pub.readContract({ address, abi, functionName: "isAvailable", args: [a] }), minDurationDays: Number(min) / 86400, priceMockUsdcUnits: String(base + premium) });
} else if (cmd === "setup" && a) {
  console.log(await setupParent(a));
} else if (cmd === "publish" && a && b) {
  const t = await loadTest(a, Number(b));
  const label = sellerLabel(t.seller), hours = Number(c ?? 24);
  const out = await publishResult(config(), label, { retrySafe: t.retrySafe, delivered: t.delivered, testedAt: t.testedAt, seller: t.seller, hcs: `${a}#${b}` }, new Date(Date.now() + hours * 3600_000));
  console.log(out);
  // The board learns the name from the log, so nothing about ENS is typed into the page.
  if (env.topicId) console.log("logged", await logToTopic(env.topicId, { kind: "ens_published", seller: t.seller, name: out.name, expiresAt: out.expiresAt, test: `${a}#${b}`, txs: out.txs }));
} else if (cmd === "revoke" && a) {
  const txs = await revokeResult(config(), a);
  console.log(txs);
  if (env.topicId) console.log("logged", await logToTopic(env.topicId, { kind: "ens_revoked", name: `${a}.${config().parent}`, txs }));
} else if (cmd === "read" && a) {
  const record = await readSeller(config(), a);
  console.log({ name: `${a}.${config().parent}`, record, decision: decide(record, new Date()) });
} else if (cmd === "profile") {
  const records = agentRecords(config().parent, env.topicId ?? "");
  console.log("tx", await setParentRecords(config(), records));
  for (const key of Object.keys(records)) console.log(key, "=>", (await publicClient().getEnsText({ name: config().parent, key }))?.slice(0, 90));
} else if (cmd === "buy" && a) {
  const label = sellerLabel(a), name = `${label}.${config().parent}`;
  const record = await readSeller(config(), label), decision = decide(record, new Date());
  console.log(`ENS  ${name}: ${record ? `retry-safe ${record.retrySafe}, ${record.revoked ? "REVOKED" : `expires ${record.expiresAt}`}` : "no such name"}`);
  if (!decision.allow) {
    console.log(`REFUSED  no payment signed (${decision.reason})`);
  } else {
    const me = env.buyer();
    const buyer = createBuyer({ accountId: me.id, privateKey: me.key, network: env.network, ledger: { get: () => [], add: () => {} }, salt: "ens-buy", maxTinybarsPerPayment: "25000000",
      daily: hederaGate(mirrorNodeUrlForNetwork(env.network), me.id, env.dailyLimits(), env.ownAccounts()) });
    const { res, txId } = await buyer.pay(a);
    console.log(`PAID  HTTP ${res.status}, payment ${txId ?? "(none)"}`);
  }
} else {
  console.error("usage: check <label> | setup <label> | publish <topicId> <seq> [hours] | revoke <sellerLabel> | read <sellerLabel> | profile | buy <seller url>");
  process.exit(1);
}
