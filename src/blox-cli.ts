// Shopper's buyer rule on a governed Account (Bloxchain Protocol, Ethereum Sepolia).
//   npm run blox -- keys                     once: add the four throwaway keys to .env (prints addresses only)
//   npm run blox -- setup                    one time: fund the keys, deploy the test tokens, mint the Account, set its rules
//   npm run blox -- clear <topic> <seq> [hrs]  clear or withdraw a seller's payout address from a logged test (default 24 h)
//   npm run blox -- pay <seller url> <amount> [--other-token]   the buyer agent pays a seller's payout address through the Account
//   npm run blox -- demo                     one allowed and three refused payments, with transaction links
//   npm run blox -- status                   balances and clearances, read from the chain
// All state that is safe to publish is kept in web/bloxchain.json (addresses and transaction hashes, never a key).
import "dotenv/config";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import {
  createPublicClient, createWalletClient, encodeFunctionData, formatEther, getAddress, http, keccak256, parseEther, parseUnits, toBytes,
  type Abi, type Address, type Hex,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import official from "@bloxchain/contracts/official-deployed-addresses.json" with { type: "json" };
import {
  BasicFactory, EngineBlox, GUARD_CONTROLLER_FUNCTION_SELECTORS as GC_SEL, GUARD_CONTROLLER_OPERATION_TYPES as GC_OP, GAS_ENVELOPE, GuardConfigActionType, GuardController,
  MetaTransactionSigner, RUNTIME_RBAC_FUNCTION_SELECTORS as RBAC_SEL, RUNTIME_RBAC_OPERATION_TYPES as RBAC_OP, RoleConfigActionType, RuntimeRBAC, TxAction, assertNetworkIsOfficial,
  basicFactorySendGasLimit, createBitmapFromActions, encodeAddFunctionToRole, encodeAddTargetToWhitelist, encodeAddWallet, encodeCreateRole, getOfficialAddress, getOfficialBasicMint,
  guardConfigBatchExecutionParams, metaTxDeadlineFor, resolveOfficialNetwork, roleConfigBatchExecutionParams,
} from "@bloxchain/sdk";
import artifacts from "../contracts/artifacts.json" with { type: "json" };
import { clearanceFor, clearanceRef, describeRevert, explainRefusal, payoutAddressFor, revertDataOf } from "./blox-guard.js";
import { loadTest } from "./report-cli.js";

const STATE_FILE = new URL("../web/bloxchain.json", import.meta.url);
const RPC = process.env.SEPOLIA_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com";
const TOPIC = process.env.HCS_TOPIC_ID ?? "0.0.11727237";
const BUYER_ROLE_NAME = "BUYER_AGENT";
const EXPLORER = "https://sepolia.etherscan.io";
// The two seller endpoints Shopper runs itself: one that is retry-safe and one that charges again. They stand in for real sellers here.
const FIXTURES = { passes: "https://shopper-service-xi.vercel.app/fixture/retry-safe/quote", fails: "https://shopper-service-xi.vercel.app/fixture/charges-again/quote" };

type Step = { step: string; outcome: "allowed" | "refused"; by?: string; name?: string; plain?: string; tx?: string; at: string };
type State = {
  chainId: number; account?: Address; gateToken?: Address; otherToken?: Address; factory?: Address;
  owner?: Address; broadcaster?: Address; recovery?: Address; buyer?: Address; shopper?: Address; buyerRole?: Hex;
  setup: Record<string, string>; clearances: { seller: string; payout: Address; until: string | null; tx: string; hcs: string }[]; demo: Step[]; updatedAt?: string;
};

const load = (): State => existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, "utf8")) : { chainId: sepolia.id, setup: {}, clearances: [], demo: [] };
const save = (s: State) => writeFileSync(STATE_FILE, JSON.stringify({ ...s, updatedAt: new Date().toISOString() }, null, 2) + "\n");
const link = (hash: string) => `${EXPLORER}/tx/${hash}`;

function keyOf(name: string): Hex {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set in .env`);
  return (v.startsWith("0x") ? v : `0x${v}`) as Hex;
}
const pub = createPublicClient({ chain: sepolia, transport: http(RPC) });
const wallet = (key: Hex) => createWalletClient({ account: privateKeyToAccount(key), chain: sepolia, transport: http(RPC) });
const keys = () => ({ shopper: keyOf("ENS_PRIVATE_KEY"), owner: keyOf("BLOX_OWNER_KEY"), broadcaster: keyOf("BLOX_BROADCASTER_KEY"), recovery: keyOf("BLOX_RECOVERY_KEY"), buyer: keyOf("BLOX_BUYER_KEY") });
const addr = (k: Hex) => privateKeyToAccount(k).address;

/** A transaction that reverted: send the same call again one block earlier and read the error the contract gives back. */
async function reasonFor(hash: Hex): Promise<string> {
  try {
    const [tx, receipt] = await Promise.all([pub.getTransaction({ hash }), pub.getTransactionReceipt({ hash })]);
    await pub.call({ account: tx.from, to: tx.to as Address, data: tx.input, gas: tx.gas, blockNumber: receipt.blockNumber - 1n });
    return "the call did not fail when replayed";
  } catch (e) {
    const raw = revertDataOf(e);
    return raw ? describeRevert(raw) : (e as Error).message.split("\n")[0];
  }
}

const gateAbi = (artifacts as unknown as Record<string, { abi: Abi; bytecode: Hex }>).ShopperGateUSD.abi;
const network = () => { const n = resolveOfficialNetwork(official as never, sepolia.id); assertNetworkIsOfficial(n); return n; };

async function ok(hash: Hex, what: string) {
  const r = await pub.waitForTransactionReceipt({ hash, timeout: 300_000, pollingInterval: 3_000 });
  if (r.status !== "success") throw new Error(`${what} reverted: ${link(hash)}`);
  return r;
}

async function deploy(key: Hex, name: "ShopperGateUSD" | "ShopperTestUSD"): Promise<Address> {
  const a = (artifacts as unknown as Record<string, { abi: Abi; bytecode: Hex }>)[name];
  const hash = await wallet(key).deployContract({ abi: a.abi, bytecode: a.bytecode });
  const r = await ok(hash, `deploy ${name}`);
  console.log(`deployed ${name} at ${r.contractAddress} (${link(hash)})`);
  return getAddress(r.contractAddress as Address);
}

/** Signs a Bloxchain batch (rules change) as `signerKey`. The broadcaster sends it. */
async function signBatch(s: State, signerKey: Hex, b: { handlerSelector: Hex; operationType: Hex; executionSelector: Hex; executionParams: Hex; gasLimit: bigint }) {
  const account = s.account as Address, signer = addr(signerKey);
  const reader = new GuardController(pub, undefined, account, sepolia);
  const params = await reader.createMetaTxParams(account, b.handlerSelector, TxAction.SIGN_META_REQUEST_AND_APPROVE, await metaTxDeadlineFor(pub, 3600n), 0n, signer);
  const sig = new MetaTransactionSigner(pub, undefined, account, sepolia);
  const unsigned = await sig.createUnsignedMetaTransactionForNew({ requester: signer, target: account, value: 0n, gasLimit: b.gasLimit, operationType: b.operationType, executionSelector: b.executionSelector, executionParams: b.executionParams }, params);
  return sig.signMetaTransaction(unsigned, signer, signerKey);
}

async function setup() {
  const k = keys(), s = load(), net = network();
  s.chainId = sepolia.id; s.owner = addr(k.owner); s.broadcaster = addr(k.broadcaster); s.recovery = addr(k.recovery); s.buyer = addr(k.buyer); s.shopper = addr(k.shopper);
  const shopper = wallet(k.shopper);

  for (const [who, a] of [["owner", s.owner], ["broadcaster", s.broadcaster]] as const) {
    const bal = await pub.getBalance({ address: a });
    if (bal < parseEther("0.003")) {
      const h = await shopper.sendTransaction({ to: a, value: parseEther("0.004") }); await ok(h, `fund ${who}`);
      console.log(`funded ${who} ${a} with 0.004 test ETH (${link(h)})`);
    }
  }
  if (!s.gateToken) { s.gateToken = await deploy(k.shopper, "ShopperGateUSD"); save(s); }
  if (!s.otherToken) { s.otherToken = await deploy(k.shopper, "ShopperTestUSD"); save(s); }

  if (!s.account) {
    const mint = getOfficialBasicMint(net);
    s.factory = getAddress(mint.factory as Address);
    const factory = new BasicFactory(pub, wallet(k.owner), s.factory, sepolia, basicFactorySendGasLimit(net));
    const r = await factory.cloneBlox({ initialOwner: s.owner, broadcaster: s.broadcaster, recovery: s.recovery, timeLockPeriodSec: 86_400n }, { from: s.owner });
    const receipt = await r.wait();
    s.account = getAddress(factory.cloneAddressFromReceipt(receipt) as Address);
    s.setup.account = r.hash; save(s);
    console.log(`governed Account ${s.account} (${link(r.hash)})`);
  }

  const account = s.account as Address, gc = (key?: Hex) => new GuardController(pub, key ? wallet(key) : undefined, account, sepolia);
  const broadcast = gc(k.broadcaster);

  if (!s.setup.whitelist) {
    const defs = getOfficialAddress(net, "GuardControllerDefinitions") as Address;
    const params = guardConfigBatchExecutionParams(pub, defs, [{ actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST, data: encodeAddTargetToWhitelist(pub, defs, EngineBlox.ERC20_TRANSFER_SELECTOR, s.gateToken as Address) }]);
    const signed = await signBatch(s, k.owner, { handlerSelector: GC_SEL.GUARD_CONFIG_BATCH_META_SELECTOR, operationType: GC_OP.CONTROLLER_CONFIG_BATCH, executionSelector: GC_SEL.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR, executionParams: params, gasLimit: GAS_ENVELOPE.guardConfigBatch });
    const res = await broadcast.guardConfigBatchRequestAndApprove(signed, { from: s.broadcaster, gas: 3_000_000n, simulationMode: "warn-only" });
    await broadcast.waitForTransactionAndAssertInner(res);
    s.setup.whitelist = res.hash; save(s);
    console.log(`whitelisted the gated token for transfer (${link(res.hash)})`);
  }

  {
    const defs = getOfficialAddress(net, "RuntimeRBACDefinitions") as Address;
    const role = keccak256(toBytes(BUYER_ROLE_NAME));
    const handler = [GC_SEL.REQUEST_AND_APPROVE_EXECUTION_SELECTOR];
    const sign = createBitmapFromActions([TxAction.SIGN_META_REQUEST_AND_APPROVE]);
    const execute = createBitmapFromActions([TxAction.EXECUTE_META_REQUEST_AND_APPROVE]);
    // One transaction per rule, so a refusal names the rule that caused it.
    const steps: { key: string; what: string; actions: { actionType: number; data: Hex }[] }[] = [
      { key: "role", what: `create ${BUYER_ROLE_NAME}`, actions: [{ actionType: RoleConfigActionType.CREATE_ROLE, data: encodeCreateRole(pub, defs, BUYER_ROLE_NAME, 1n) }] },
      { key: "wallet", what: `add the buyer key ${s.buyer} to it`, actions: [{ actionType: RoleConfigActionType.ADD_WALLET, data: encodeAddWallet(pub, defs, role, s.buyer as Address) }] },
      // The buyer may sign a governed transfer and may sign nothing else.
      { key: "buyerTransfer", what: "let the buyer sign a governed transfer", actions: [{ actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE, data: encodeAddFunctionToRole(pub, defs, role, { functionSelector: EngineBlox.ERC20_TRANSFER_SELECTOR, grantedActionsBitmap: sign, handlerForSelectors: handler }) }] },
      { key: "buyerHandler", what: "let the buyer use the request-and-approve entry point", actions: [{ actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE, data: encodeAddFunctionToRole(pub, defs, role, { functionSelector: GC_SEL.REQUEST_AND_APPROVE_EXECUTION_SELECTOR, grantedActionsBitmap: sign, handlerForSelectors: handler }) }] },
      // The broadcaster may submit that transfer.
      { key: "broadcasterTransfer", what: "let the broadcaster submit a governed transfer", actions: [{ actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE, data: encodeAddFunctionToRole(pub, defs, EngineBlox.BROADCASTER_ROLE, { functionSelector: EngineBlox.ERC20_TRANSFER_SELECTOR, grantedActionsBitmap: execute, handlerForSelectors: handler }) }] },
    ];
    const rbac = new RuntimeRBAC(pub, wallet(k.broadcaster), account, sepolia);
    for (const st of steps) {
      if (s.setup[`roles.${st.key}`]) continue;
      const params = roleConfigBatchExecutionParams(pub, defs, st.actions as never);
      const signed = await signBatch(s, k.owner, { handlerSelector: RBAC_SEL.ROLE_CONFIG_BATCH_META_SELECTOR, operationType: RBAC_OP.ROLE_CONFIG_BATCH, executionSelector: RBAC_SEL.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR, executionParams: params, gasLimit: 3_000_000n });
      const res = await rbac.roleConfigBatchRequestAndApprove(signed, { from: s.broadcaster, gas: 5_000_000n, simulationMode: "warn-only" });
      try { await broadcast.waitForTransactionAndAssertInner(res); } catch (e) { throw new Error(`rule "${st.what}" was refused: ${link(res.hash)}\n${(e as Error).message.split("\n")[0]}`); }
      s.buyerRole = role; s.setup[`roles.${st.key}`] = res.hash; save(s);
      console.log(`${st.what} (${link(res.hash)})`);
    }
  }

  if (!s.setup.funding) {
    const gate = s.gateToken as Address, other = s.otherToken as Address;
    const a = await shopper.writeContract({ address: gate, abi: gateAbi, functionName: "mint", args: [account, parseUnits("1000", 6)] }); await ok(a, "mint gate token");
    const b = await shopper.writeContract({ address: other, abi: (artifacts as unknown as Record<string, { abi: Abi }>).ShopperTestUSD.abi, functionName: "mint", args: [account, parseUnits("1000", 6)] }); await ok(b, "mint other token");
    s.setup.funding = a; save(s);
    console.log(`Account holds 1000 sgUSD and 1000 sUSD (${link(a)})`);
  }
  console.log("setup done:", { account: s.account, gateToken: s.gateToken, otherToken: s.otherToken });
}

/** Shopper clears (or withdraws) a seller's stand-in payout address from a logged test, with the same rule the buyer uses on Hedera. */
async function clear(topic: string, seq: number, hours: number) {
  const k = keys(), s = load(), t = await loadTest(topic, seq), now = new Date();
  const yes = clearanceFor({ retrySafe: t.retrySafe, delivered: t.delivered, testedAt: t.testedAt }, now);
  const payout = payoutAddressFor(t.seller), until = yes ? BigInt(Math.floor(now.getTime() / 1000) + hours * 3600) : 0n;
  const hash = await wallet(k.shopper).writeContract({ address: s.gateToken as Address, abi: gateAbi, functionName: "setCleared", args: [payout, until, clearanceRef(t.seller)] });
  await ok(hash, "setCleared");
  s.clearances = s.clearances.filter((c) => c.payout !== payout);
  s.clearances.push({ seller: t.seller, payout, until: yes ? new Date(Number(until) * 1000).toISOString() : null, tx: hash, hcs: `${topic}#${seq}` });
  save(s);
  console.log(yes ? `cleared ${payout} for ${hours} h: ${t.seller} (retry-safe ${t.retrySafe}, HCS #${seq}) ${link(hash)}` : `NOT cleared: ${t.seller} (retry-safe ${t.retrySafe}, HCS #${seq}); the clearance is withdrawn ${link(hash)}`);
}

/** The buyer agent signs a governed transfer; the broadcaster sends it. Returns what happened, on chain. */
async function pay(s: State, to: Address, amount: bigint, token: Address, label: string): Promise<Step> {
  const k = keys(), account = s.account as Address, buyer = addr(k.buyer), at = new Date().toISOString();
  const data = encodeFunctionData({ abi: gateAbi, functionName: "transfer", args: [to, amount] });
  const reader = new GuardController(pub, undefined, account, sepolia);
  const params = await reader.createMetaTxParams(account, GC_SEL.REQUEST_AND_APPROVE_EXECUTION_SELECTOR, TxAction.SIGN_META_REQUEST_AND_APPROVE, await metaTxDeadlineFor(pub, 3600n), 0n, buyer);
  const sig = new MetaTransactionSigner(pub, undefined, account, sepolia);
  const unsigned = await sig.createUnsignedMetaTransactionForNew({ requester: buyer, target: token, value: 0n, gasLimit: 300_000n, operationType: keccak256(toBytes("ERC20_TRANSFER")), executionSelector: EngineBlox.ERC20_TRANSFER_SELECTOR, executionParams: `0x${data.slice(10)}` as Hex }, params);
  const signed = await sig.signMetaTransaction(unsigned, buyer, k.buyer);
  const gc = new GuardController(pub, wallet(k.broadcaster), account, sepolia);
  // Simulation is skipped on purpose: a refusal has to reach the chain to be proof of anything.
  const res = await gc.requestAndApproveExecution(signed, { from: s.broadcaster as Address, gas: 4_000_000n, simulationMode: "skip" });
  const receipt = await pub.waitForTransactionReceipt({ hash: res.hash, timeout: 300_000, pollingInterval: 3_000 });
  if (receipt.status !== "success") {
    // The Account itself said no, so the whole transaction reverted. Replay it to read the error.
    const r = explainRefusal(await reasonFor(res.hash));
    return { step: label, outcome: "refused", by: r.by, name: r.name, plain: r.plain, tx: res.hash, at };
  }
  try { await gc.waitForTransactionAndAssertInner(res); } catch {
    const r = await innerReason(account, token, to, amount);
    return { step: label, outcome: "refused", by: r.by, name: r.name, plain: `${r.plain} The Account accepted the request and the token refused inside it, so no money moved.`, tx: res.hash, at };
  }
  return { step: label, outcome: "allowed", tx: res.hash, at };
}

/** The Account accepted the request and the token call inside it failed: ask the chain what the token says to that exact transfer. */
async function innerReason(account: Address, token: Address, to: Address, amount: bigint) {
  try {
    await pub.simulateContract({ account, address: token, abi: gateAbi, functionName: "transfer", args: [to, amount] });
    return explainRefusal("the transfer works when asked again");
  } catch (e) { return explainRefusal(e); }
}

async function demo() {
  const s = load();
  if (!s.account || !s.gateToken || !s.otherToken) throw new Error("run setup first");
  const k = keys(), steps: Step[] = [];
  const passes = payoutAddressFor(FIXTURES.passes), fails = payoutAddressFor(FIXTURES.fails), amount = parseUnits("10", 6);
  const before = await balance(s.gateToken, passes);

  steps.push(await pay(s, passes, amount, s.gateToken, "pay a seller that passed the retry test"));
  steps.push(await pay(s, fails, amount, s.gateToken, "pay a seller that charged twice"));
  steps.push(await pay(s, passes, amount, s.otherToken, "pay in a token the Account does not allow"));
  steps.push(await tryEditRules(s, k.buyer));

  const after = await balance(s.gateToken, passes);
  console.log(`seller that passed: balance ${before} -> ${after}`);
  for (const x of steps) console.log(`${x.outcome.toUpperCase().padEnd(8)} ${x.step}${x.name ? ` [${x.by}: ${x.name}]` : ""} ${x.tx ? link(x.tx) : ""}`);
  s.demo = steps; save(s);
}

/** The buyer agent tries to add a token to the Account's whitelist. Only the owner may change rules. */
async function tryEditRules(s: State, buyerKey: Hex): Promise<Step> {
  const net = network(), account = s.account as Address, k = keys(), at = new Date().toISOString();
  const defs = getOfficialAddress(net, "GuardControllerDefinitions") as Address;
  const params = guardConfigBatchExecutionParams(pub, defs, [{ actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST, data: encodeAddTargetToWhitelist(pub, defs, EngineBlox.ERC20_TRANSFER_SELECTOR, s.otherToken as Address) }]);
  try {
    const signed = await signBatch(s, buyerKey, { handlerSelector: GC_SEL.GUARD_CONFIG_BATCH_META_SELECTOR, operationType: GC_OP.CONTROLLER_CONFIG_BATCH, executionSelector: GC_SEL.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR, executionParams: params, gasLimit: GAS_ENVELOPE.guardConfigBatch });
    const gc = new GuardController(pub, wallet(k.broadcaster), account, sepolia);
    const res = await gc.guardConfigBatchRequestAndApprove(signed, { from: s.broadcaster as Address, gas: 3_000_000n, simulationMode: "skip" });
    const receipt = await pub.waitForTransactionReceipt({ hash: res.hash, timeout: 300_000, pollingInterval: 3_000 });
    if (receipt.status === "success") { try { await gc.waitForTransactionAndAssertInner(res); return { step: "the buyer agent tries to change the Account's rules", outcome: "allowed", tx: res.hash, at }; } catch { /* refused inside */ } }
    const r = explainRefusal(await reasonFor(res.hash));
    return { step: "the buyer agent tries to change the Account's rules", outcome: "refused", by: r.by, name: r.name, plain: r.plain, tx: res.hash, at };
  } catch (e) {
    // Refused before it was sent: say so honestly, with no transaction to link.
    const r = explainRefusal(e);
    if (r.name === "unknown") throw e; // an unrecognised failure is not a refusal we can claim
    return { step: "the buyer agent tries to change the Account's rules", outcome: "refused", by: r.by, name: r.name, plain: `${r.plain} (refused before it was sent, no transaction)`, at };
  }
}

/** Adds any missing throwaway key to .env. Only the public addresses are printed. */
function keysCmd() {
  const names = ["BLOX_OWNER_KEY", "BLOX_BROADCASTER_KEY", "BLOX_RECOVERY_KEY", "BLOX_BUYER_KEY"];
  for (const n of names) {
    const have = process.env[n];
    const key = (have ? (have.startsWith("0x") ? have : `0x${have}`) : generatePrivateKey()) as Hex;
    if (!have) appendFileSync(new URL("../.env", import.meta.url), `${n}=${key}\n`);
    console.log(`${n}: ${have ? "already set" : "added"}, address ${privateKeyToAccount(key).address}`);
  }
}

/** Re-reads the reason for every refused transaction already saved (no new transactions). */
async function reasons() {
  const s = load();
  for (const x of s.demo) {
    if (x.outcome !== "refused" || !x.tx) continue;
    // Only a transaction that reverted can be replayed. One the Account accepted and the token refused inside keeps the reason read when it ran.
    if ((await pub.getTransactionReceipt({ hash: x.tx as Hex })).status === "success") continue;
    const r = explainRefusal(await reasonFor(x.tx as Hex));
    x.by = r.by; x.name = r.name; x.plain = r.plain;
    console.log(`${x.step}: ${r.by} / ${r.name}`);
  }
  save(s);
}

async function balance(token: Address, who: Address): Promise<string> {
  const v = await pub.readContract({ address: token, abi: gateAbi, functionName: "balanceOf", args: [who] }) as bigint;
  return `${Number(v) / 1e6} sgUSD`;
}

async function status() {
  const s = load();
  if (!s.account || !s.gateToken) { console.log("not set up yet"); return; }
  const now = Math.floor(Date.now() / 1000);
  console.log({ account: s.account, gateToken: s.gateToken, accountBalance: await balance(s.gateToken, s.account) });
  for (const c of s.clearances) {
    const until = await pub.readContract({ address: s.gateToken, abi: gateAbi, functionName: "clearedUntil", args: [c.payout] }) as bigint;
    console.log(`${c.seller}\n  payout ${c.payout} cleared until ${until > 0n ? new Date(Number(until) * 1000).toISOString() : "never"} (${Number(until) > now ? "active" : "not cleared"}) paid ${await balance(s.gateToken, c.payout)}`);
  }
  const eth = (a?: Address) => a ? pub.getBalance({ address: a }).then(formatEther) : Promise.resolve("?");
  console.log({ ownerEth: await eth(s.owner), broadcasterEth: await eth(s.broadcaster), shopperEth: await eth(s.shopper) });
}

const [cmd, a, b, c] = process.argv.slice(2);
if (cmd === "keys") keysCmd();
else if (cmd === "setup") await setup();
else if (cmd === "clear" && a && b) await clear(a, Number(b), Number(c ?? 24));
else if (cmd === "pay" && a && b) {
  const s = load(), other = process.argv.includes("--other-token");
  const step = await pay(s, payoutAddressFor(a), parseUnits(b, 6), (other ? s.otherToken : s.gateToken) as Address, `pay ${a}`);
  console.log(step);
} else if (cmd === "demo") await demo();
else if (cmd === "status") await status();
else if (cmd === "reasons") await reasons();
else console.log("usage: npm run blox -- keys | setup | clear <topic> <seq> [hours] | pay <seller url> <amount> [--other-token] | demo | status");
