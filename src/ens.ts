// Seller test results as ENSv2 names on Sepolia.
// Each tested seller gets a subname of Shopper's own name, in Shopper's own registry. The subname carries the result
// as text records and EXPIRES: a result is only a promise for a while. A failed re-test revokes it (unregister).
// A buyer reads the name's on-chain state first, then the records, and refuses to pay if it is gone, expired or failing.
// Addresses: https://docs.ens.domains/learn/deployments (Sepolia, ENSv2). ABIs and role bits: verified sources on Sourcify.
import "dotenv/config";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createPublicClient, createWalletClient, encodeFunctionData, http, labelhash, parseAbi, toHex, zeroAddress, zeroHash, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { packetToBytes } from "viem/ens";
import type { SellerRecord } from "./policy.js";

export const ENSV2 = {
  ethRegistrar: "0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3",
  factory: "0xda70306c98e97ece36f997a21368e53298572991",
  userRegistryImpl: "0x9bd8a88719068d09ecee662f36c0e3856708366a",
  resolverImpl: "0x115eb53f0c60696633855f90b138178fb40b2b2c",
  mockUsdc: "0x240b0316df57887dbbe58b586508b19e633a14aa",
} as const satisfies Record<string, Address>;

// RegistryRolesLib / PermissionedResolverLib in the deployed sources.
const REGISTRY_ROLES = (1n << 0n) | (1n << 12n) | (1n << 16n) | (1n << 24n); // register, unregister, renew, set resolver
const RESOLVER_ROLE_SET_TEXT = 1n << 4n;
const STATUS_REGISTERED = 2;

const registrarAbi = parseAbi([
  "function MIN_COMMITMENT_AGE() view returns (uint64)",
  "function MIN_REGISTER_DURATION() view returns (uint64)",
  "function isAvailable(string label) view returns (bool)",
  "function getRegisterPrice(string label, uint64 duration, address paymentToken) view returns (uint256 base, uint256 premium)",
  "function makeCommitment(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, bytes32 referrer) view returns (bytes32)",
  "function commit(bytes32 commitment)",
  "function register(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, address paymentToken, bytes32 referrer) returns (uint256 tokenId)",
]);
const factoryAbi = parseAbi(["function deployProxy(address implementation, uint256 salt, bytes data) returns (address proxy)"]);
const registryAbi = parseAbi([
  "struct Grant { address account; uint256 roleBitmap; }",
  "struct State { uint8 status; uint64 expiry; address latestOwner; uint256 tokenId; uint256 resource; }",
  "function initialize(Grant[] grants)",
  "function register(string label, address owner, address registry, address resolver, uint256 roleBitmap, uint64 expiry) returns (uint256)",
  "function unregister(uint256 anyId)",
  "function getState(uint256 anyId) view returns (State state)",
]);
const resolverAbi = parseAbi([
  "struct Grant { address account; uint256 roleBitmap; }",
  "function initialize(Grant[] grants, bytes[] calls)",
  "function setText(bytes name, string key, string value)",
  "function multicall(bytes[] calls) returns (bytes[] results)",
]);
const usdcAbi = parseAbi(["function mint(address to, uint256 amount)", "function approve(address spender, uint256 value) returns (bool)"]);

export type EnsConfig = { parent: string; registry: Address; resolver: Address };
const CONFIG_FILE = "ens.json"; // public addresses only; written by setup, committed so readers need no secrets
export const loadConfig = (): EnsConfig | null => (existsSync(CONFIG_FILE) ? (JSON.parse(readFileSync(CONFIG_FILE, "utf8")) as EnsConfig) : null);

const transport = () => http(process.env.SEPOLIA_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com");
export const publicClient = () => createPublicClient({ chain: sepolia, transport: transport() });
function wallet() {
  const key = process.env.ENS_PRIVATE_KEY;
  if (!key) throw new Error("ENS_PRIVATE_KEY is not set; run `npm run setup:ens`");
  const account = privateKeyToAccount(key as Hex);
  return { account, client: createWalletClient({ account, chain: sepolia, transport: transport() }) };
}
const dns = (name: string): Hex => toHex(packetToBytes(name));
const idOf = (label: string): bigint => BigInt(labelhash(label));

/** A stable, readable label for a seller endpoint: host plus path, lowercase, a-z 0-9 and hyphens, at most 60 chars. */
export function sellerLabel(url: string): string {
  const u = new URL(url);
  const slug = `${u.hostname.replace(/\.(vercel\.app|com|io|xyz|dev|app|net|org)$/, "")}${u.pathname}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (!slug) throw new Error("cannot derive a label from this url");
  return slug.slice(0, 60).replace(/-+$/, "");
}

export const KEYS = { retrySafe: "shopper.retry-safe", delivered: "shopper.delivered", testedAt: "shopper.tested-at", seller: "shopper.seller", hcs: "shopper.hcs", status: "shopper.status" } as const;

// Every write is simulated first, so a wrong role or argument fails before any gas is spent.
/**
 * Waits for a transaction's receipt. A public RPC can fail to report a receipt that already exists; on 4 Dec 2026 that
 * made a finished name update look failed, so its log entry was never written. When the normal wait gives up, ask for
 * the receipt directly a few times before calling it a failure.
 */
export async function receiptOf<R>(wait: () => Promise<R>, direct: () => Promise<R | null>, tries = 10, gapMs = 4_000): Promise<R> {
  try { return await wait(); } catch (e) {
    for (let i = 0; i < tries; i++) {
      const r = await direct().catch(() => null);
      if (r) return r;
      await new Promise((ok) => setTimeout(ok, gapMs));
    }
    throw e;
  }
}

/** Runs `fn` again after a wait when it throws, up to `attempts` times in all, and throws the last error. */
export async function retrying<T>(fn: () => Promise<T>, attempts: number, waitMs: number, sleep: (ms: number) => Promise<unknown> = (ms) => new Promise((ok) => setTimeout(ok, ms))): Promise<T> {
  for (let n = 1; ; n++) {
    try { return await fn(); } catch (e) {
      if (n >= attempts) throw e;
      await sleep(waitMs);
    }
  }
}

// How often the dry run of a transaction is asked again when it follows another transaction of ours (see publishResult).
const DRY_RUNS_AFTER_A_WRITE = 5;

async function send(request: Parameters<ReturnType<typeof publicClient>["simulateContract"]>[0], dryRuns = 1): Promise<{ hash: Hex; result: unknown }> {
  const pub = publicClient(), { account, client } = wallet();
  // Only the dry run is repeated. Nothing has been sent at that point, so asking again cannot send a transaction twice.
  const sim = await retrying(() => pub.simulateContract({ ...request, account } as never), dryRuns, 3_000);
  const hash = await client.writeContract(sim.request as never);
  const receipt = await receiptOf(() => pub.waitForTransactionReceipt({ hash, timeout: 45_000 }), () => pub.getTransactionReceipt({ hash }));
  if (receipt.status !== "success") throw new Error(`transaction reverted: ${hash}`);
  return { hash, result: sim.result };
}

/** One-time: Shopper's own resolver and registry, then the parent .eth name pointing at both. */
export async function setupParent(label: string, log: (m: string) => void = console.log): Promise<EnsConfig> {
  const pub = publicClient(), { account } = wallet(), me = account.address;
  if (!(await pub.readContract({ address: ENSV2.ethRegistrar, abi: registrarAbi, functionName: "isAvailable", args: [label] }))) throw new Error(`${label}.eth is not available`);
  const salt = BigInt(Date.now());

  const r1 = await send({ address: ENSV2.factory, abi: factoryAbi, functionName: "deployProxy",
    args: [ENSV2.resolverImpl, salt, encodeFunctionData({ abi: resolverAbi, functionName: "initialize", args: [[{ account: me, roleBitmap: RESOLVER_ROLE_SET_TEXT }], []] })] });
  const resolver = r1.result as Address; log(`resolver ${resolver} (${r1.hash})`);
  const r2 = await send({ address: ENSV2.factory, abi: factoryAbi, functionName: "deployProxy",
    args: [ENSV2.userRegistryImpl, salt + 1n, encodeFunctionData({ abi: registryAbi, functionName: "initialize", args: [[{ account: me, roleBitmap: REGISTRY_ROLES }]] })] });
  const registry = r2.result as Address; log(`registry ${registry} (${r2.hash})`);

  const duration = await pub.readContract({ address: ENSV2.ethRegistrar, abi: registrarAbi, functionName: "MIN_REGISTER_DURATION" });
  const [base, premium] = await pub.readContract({ address: ENSV2.ethRegistrar, abi: registrarAbi, functionName: "getRegisterPrice", args: [label, duration, ENSV2.mockUsdc] });
  const price = base + premium;
  log(`mint ${(await send({ address: ENSV2.mockUsdc, abi: usdcAbi, functionName: "mint", args: [me, price] })).hash}`);
  log(`approve ${(await send({ address: ENSV2.mockUsdc, abi: usdcAbi, functionName: "approve", args: [ENSV2.ethRegistrar, price] })).hash}`);

  const secret = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const commitment = await pub.readContract({ address: ENSV2.ethRegistrar, abi: registrarAbi, functionName: "makeCommitment", args: [label, me, secret, registry, resolver, duration, zeroHash] });
  log(`commit ${(await send({ address: ENSV2.ethRegistrar, abi: registrarAbi, functionName: "commit", args: [commitment] })).hash}`);
  const wait = Number(await pub.readContract({ address: ENSV2.ethRegistrar, abi: registrarAbi, functionName: "MIN_COMMITMENT_AGE" })) + 15;
  log(`waiting ${wait}s for the commitment to mature`);
  await new Promise((r) => setTimeout(r, wait * 1000));
  log(`register ${(await send({ address: ENSV2.ethRegistrar, abi: registrarAbi, functionName: "register", args: [label, me, secret, registry, resolver, duration, ENSV2.mockUsdc, zeroHash] })).hash}`);

  const config: EnsConfig = { parent: `${label}.eth`, registry, resolver };
  writeFileSync(CONFIG_FILE, `${JSON.stringify(config, null, 2)}\n`);
  return config;
}

export type Published = { name: string; expiresAt: string; txs: Hex[] };

/** Publishes one test result as `<label>.<parent>` that expires at `expiresAt`. Replaces an earlier result for the same label. */
export async function publishResult(config: EnsConfig, label: string, r: { retrySafe: string; delivered: boolean; testedAt: string; seller: string; hcs?: string }, expiresAt: Date): Promise<Published> {
  const pub = publicClient(), { account } = wallet(), name = `${label}.${config.parent}`, txs: Hex[] = [];
  const state = await pub.readContract({ address: config.registry, abi: registryAbi, functionName: "getState", args: [idOf(label)] });
  // Expiry can only be extended on a live name, so a still-registered name is removed and registered again.
  const wasLive = state.status === STATUS_REGISTERED;
  if (wasLive) txs.push((await send({ address: config.registry, abi: registryAbi, functionName: "unregister", args: [idOf(label)] })).hash);
  // Right after one of our transactions the RPC can still answer from the block before it. The dry run of the next
  // step is then refused (a register straight after an unregister reverted with 0xdef545a4 on 5 Dec 2026, twice),
  // and the name was left unregistered for a seller that had just passed. So the dry run is asked again a few times.
  txs.push((await send({ address: config.registry, abi: registryAbi, functionName: "register",
    args: [label, account.address, zeroAddress, config.resolver, 0n, BigInt(Math.floor(expiresAt.getTime() / 1000))] }, wasLive ? DRY_RUNS_AFTER_A_WRITE : 1)).hash);
  const records: [string, string][] = [[KEYS.retrySafe, r.retrySafe], [KEYS.delivered, String(r.delivered)], [KEYS.testedAt, r.testedAt], [KEYS.seller, r.seller], [KEYS.hcs, r.hcs ?? ""], [KEYS.status, "active"]];
  txs.push((await send({ address: config.resolver, abi: resolverAbi, functionName: "multicall",
    args: [records.map(([k, v]) => encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: [dns(name), k, v] }))] }, DRY_RUNS_AFTER_A_WRITE)).hash);
  return { name, expiresAt: expiresAt.toISOString(), txs };
}

/** Sets text records on the parent name itself, e.g. the ENSIP-26 agent records that say what this agent is and where to reach it. */
export async function setParentRecords(config: EnsConfig, records: Record<string, string>): Promise<Hex> {
  const calls = Object.entries(records).map(([k, v]) => encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: [dns(config.parent), k, v] }));
  return (await send({ address: config.resolver, abi: resolverAbi, functionName: "multicall", args: [calls] })).hash;
}

/** Revokes a result: marks it revoked, then unregisters the name so its on-chain state is no longer REGISTERED. */
export async function revokeResult(config: EnsConfig, label: string): Promise<Hex[]> {
  const name = `${label}.${config.parent}`;
  const a = await send({ address: config.resolver, abi: resolverAbi, functionName: "setText", args: [dns(name), KEYS.status, "revoked"] });
  const b = await send({ address: config.registry, abi: registryAbi, functionName: "unregister", args: [idOf(label)] });
  return [a.hash, b.hash];
}

/**
 * What a buyer reads before paying. The registry state decides whether the name is alive; text records alone are not
 * trusted, because a resolver can keep answering for a name that has expired or been unregistered.
 */
export async function readSeller(config: EnsConfig, label: string): Promise<SellerRecord | null> {
  const pub = publicClient(), name = `${label}.${config.parent}`;
  const state = await pub.readContract({ address: config.registry, abi: registryAbi, functionName: "getState", args: [idOf(label)] });
  if (state.latestOwner === zeroAddress && state.expiry === 0n) return null; // never registered
  const text = (key: string) => pub.getEnsText({ name, key }).catch(() => null);
  const [retrySafe, delivered, testedAt, status] = await Promise.all([text(KEYS.retrySafe), text(KEYS.delivered), text(KEYS.testedAt), text(KEYS.status)]);
  const alive = state.status === STATUS_REGISTERED;
  return {
    retrySafe: retrySafe === "yes" || retrySafe === "no" ? retrySafe : "unknown",
    delivered: delivered === "true",
    testedAt: testedAt ?? "",
    expiresAt: new Date(Number(state.expiry) * 1000).toISOString(),
    revoked: status === "revoked" || (!alive && Number(state.expiry) * 1000 > Date.now()),
  };
}
