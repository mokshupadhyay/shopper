// What the board shows for a seller's ENS name, worked out from a live read of the ENSv2 registry on Sepolia.
// Pure: the chain read itself is `readSeller` in ens.ts. The decision is the buyer's own `decide`, not a copy of it.
import { decide, type Decision, type SellerRecord } from "./policy.js";

export const MAX_NAMES = 30;
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** Labels from a query value like "a,b,c": lowercase, no duplicates, order kept. Throws on anything that is not a valid label. */
export function parseLabels(raw: unknown): string[] {
  if (typeof raw !== "string" || raw.trim() === "") throw new Error("labels is required, for example ?labels=one,two");
  const labels = [...new Set(raw.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean))];
  if (labels.length === 0) throw new Error("labels is required, for example ?labels=one,two");
  if (labels.length > MAX_NAMES) throw new Error(`at most ${MAX_NAMES} names at a time`);
  const bad = labels.find((l) => !LABEL.test(l));
  if (bad !== undefined) throw new Error(`"${bad.slice(0, 70)}" is not a valid name label`);
  return labels;
}

export type NameState = "active" | "expired" | "revoked" | "none";
export type NameView = {
  label: string;
  name: string;
  state: NameState;
  retrySafe: SellerRecord["retrySafe"] | null;
  testedAt: string | null;
  expiresAt: string | null;
  /** The buyer's answer for this name right now: `allow` and the reason it gives. */
  decision: Decision;
  readAt: string;
};

export function nameView(label: string, parent: string, record: SellerRecord | null, now: Date): NameView {
  const expired = record?.expiresAt !== undefined && now.getTime() >= Date.parse(record.expiresAt);
  const state: NameState = record === null ? "none" : record.revoked === true ? "revoked" : expired ? "expired" : "active";
  return {
    label, name: `${label}.${parent}`, state,
    retrySafe: record?.retrySafe ?? null, testedAt: record?.testedAt || null, expiresAt: record?.expiresAt ?? null,
    decision: decide(record, now), readAt: now.toISOString(),
  };
}
