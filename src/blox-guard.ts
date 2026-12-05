// Shopper's buyer rule as an on-chain rule (Sepolia, Bloxchain governed Account + a gated test token).
// Pure helpers only: no network, no files. The chain calls are in blox-cli.ts.
import { decodeErrorResult, keccak256, parseAbi, toBytes, type Address, type Hex } from "viem";
import { decide, type SellerRecord } from "./policy.js";

/**
 * A stand-in EVM payout address for a seller. The sellers Shopper tests live on Hedera; the governed Account lives
 * on Sepolia, so each seller gets a fixed address derived from its url. Nobody holds a key for it. It is only a place
 * the test token can be sent, and it makes the same url map to the same address every time.
 */
export function payoutAddressFor(sellerUrl: string): Address {
  const u = new URL(sellerUrl);
  const key = `shopper-payout:${u.hostname.toLowerCase()}${u.pathname.replace(/\/+$/, "")}`;
  return `0x${keccak256(toBytes(key)).slice(-40)}` as Address;
}

/** The same rule the buyer uses before paying on Hedera (src/policy.ts): a seller is cleared only if the rule allows it. */
export function clearanceFor(record: SellerRecord | null, now: Date): boolean {
  return decide(record, now).allow;
}

/** The reference stored with a clearance: the hash of the seller url, the same string the board shows as the test's seller. */
export function clearanceRef(sellerUrl: string): `0x${string}` {
  return keccak256(toBytes(sellerUrl));
}

export type Refusal = {
  /** Which part of the setup said no. */
  by: "governed account" | "gated token" | "role rules" | "unknown";
  /** The revert name as the contract reports it. */
  name: string;
  plain: string;
};

const KNOWN: { name: string; by: Refusal["by"]; plain: string }[] = [
  { name: "TargetNotWhitelisted", by: "governed account", plain: "The Account only calls token contracts on its list, and this one is not on it." },
  { name: "RecipientNotCleared", by: "gated token", plain: "The token only pays addresses Shopper has cleared, and this seller is not cleared." },
  { name: "SignerNotAuthorized", by: "role rules", plain: "This key has no right to change the Account's rules." },
  { name: "NoPermission", by: "role rules", plain: "This key has no right to do that on the Account." },
];

function textOf(error: unknown, depth = 0): string {
  if (depth > 6 || error === null || error === undefined) return "";
  if (typeof error === "string") return error;
  if (typeof error !== "object") return String(error);
  const e = error as Record<string, unknown>;
  const own = [e.shortMessage, e.message, e.details, e.reason, e.errorName, (e.data as { errorName?: unknown } | undefined)?.errorName]
    .filter((x): x is string => typeof x === "string").join(" ");
  const meta = Array.isArray(e.metaMessages) ? e.metaMessages.join(" ") : "";
  return `${own} ${meta} ${textOf(e.cause, depth + 1)}`;
}

/** Turns a failed call into which rule refused it. Anything unrecognised stays "unknown" and keeps its first line. */
export function explainRefusal(error: unknown): Refusal {
  const text = textOf(error);
  const hit = KNOWN.find((k) => text.includes(k.name));
  if (hit) return { by: hit.by, name: hit.name, plain: hit.plain };
  return { by: "unknown", name: "unknown", plain: text.trim().split("\n")[0].slice(0, 200) || "the call failed for a reason that was not recognised" };
}

// The refusals we expect. The first three are the exact signatures in the Bloxchain contract ABIs (EngineBlox);
// the last is our own gated token.
const REFUSALS = parseAbi([
  "error TargetNotWhitelisted(address target, bytes4 selector)",
  "error NoPermission(address caller)",
  "error SignerNotAuthorized(address signer)",
  "error RecipientNotCleared(address recipient)",
]);

/** The raw revert data (0x, 4-byte selector, arguments) in an error from viem, wherever it is nested in the cause chain. */
export function revertDataOf(error: unknown, depth = 0): Hex | undefined {
  if (!error || typeof error !== "object" || depth > 8) return undefined;
  const e = error as { data?: unknown; cause?: unknown };
  if (typeof e.data === "string" && /^0x[0-9a-fA-F]{8,}$/.test(e.data)) return e.data as Hex;
  if (e.data && typeof e.data === "object") { const inner = revertDataOf(e.data, depth + 1); if (inner) return inner; }
  return revertDataOf(e.cause, depth + 1);
}

/** Reads revert data into `Name(arg, arg)`. Data we do not know stays visible as its selector. */
export function describeRevert(data: Hex): string {
  try {
    const d = decodeErrorResult({ abi: REFUSALS, data });
    return `${d.errorName}(${(d.args ?? []).join(", ")})`;
  } catch { return `unknown error ${data.slice(0, 10)}`; }
}
