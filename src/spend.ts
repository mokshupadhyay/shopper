// The buyer's daily limit. What an account paid out in the last 24 hours is read from Hedera's mirror node, not from
// a local file, so the total holds across restarts and machines and cannot be reset by deleting state.
// All amounts are whole numbers in the asset's smallest unit (tinybars for HBAR). Assets are never added together.

export const DAY_MS = 24 * 60 * 60 * 1000;
const HBAR = "0.0.0";
// A payment this process signed moments ago may not be on the mirror node yet. It is counted on top for this long.
// It can briefly be counted twice, which only makes the limit stricter.
const MIRROR_LAG_MS = 60_000;

type Transfer = { account: string; amount: number; token_id?: string };
export type MirrorTx = { result?: string; transfers?: Transfer[]; token_transfers?: Transfer[] };

/**
 * Units of `asset` that left `account` in one transaction. Money sent to an account in `own` (ours as well) is not
 * spending, so it is taken off. A fee the account paid itself is counted, which errs on the strict side.
 */
export function outflow(tx: MirrorTx, account: string, asset: string, own: string[] = []): bigint {
  if (tx.result !== undefined && tx.result !== "SUCCESS") return 0n;
  const rows = asset === HBAR ? tx.transfers ?? [] : (tx.token_transfers ?? []).filter((t) => t.token_id === asset);
  let debit = 0n, toOwn = 0n;
  for (const t of rows) {
    if (!Number.isSafeInteger(t.amount)) throw new Error("mirror node returned an amount that is not a safe whole number");
    if (t.account === account && t.amount < 0) debit += BigInt(-t.amount);
    else if (t.account !== account && t.amount > 0 && own.includes(t.account)) toOwn += BigInt(t.amount);
  }
  return debit > toOwn ? debit - toOwn : 0n;
}

/** Total `asset` paid out by `account` since `sinceMs`. Throws when the total cannot be read in full: no guessing. */
export async function spentSince(mirrorUrl: string, account: string, asset: string, sinceMs: number, own: string[] = [], fetchImpl: typeof fetch = fetch): Promise<bigint> {
  let next: string | null = `/api/v1/transactions?account.id=${account}&timestamp=gte:${Math.floor(sinceMs / 1000)}&transactiontype=cryptotransfer&result=success&type=debit&limit=100&order=desc`;
  let total = 0n;
  for (let page = 0; next; page++) {
    if (page >= 20) throw new Error("too many transactions in the last 24 hours to total");
    const r = await fetchImpl(mirrorUrl + next, { signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(`mirror node answered ${r.status}`);
    const j = (await r.json()) as { transactions?: MirrorTx[]; links?: { next?: string | null } };
    for (const tx of j.transactions ?? []) total += outflow(tx, account, asset, own);
    next = j.links?.next ?? null;
  }
  return total;
}

export interface DailyGate {
  /** Why a payment of `amount` must not be made now, or null when it fits under today's limit. */
  refuse(asset: string, amount: string): Promise<string | null>;
  /** Tell the gate a payment was just signed, so it counts before the mirror node shows it. */
  signed(asset: string, amount: string): void;
  /** Limit and last-24-hours total for one asset, for showing. */
  status(asset: string): Promise<{ asset: string; limit: string; spentLast24h: string }>;
}

/**
 * `limits` maps an asset id to the most that may leave the account in any 24 hours. `spent` returns the total so far.
 * Anything that cannot be checked is refused: an asset with no limit, a bad amount, a total that cannot be read.
 */
export function dailyGate(limits: Record<string, string>, spent: (asset: string) => Promise<bigint>, now: () => number = Date.now): DailyGate {
  const recent: { asset: string; amount: bigint; at: number }[] = [];
  const pending = (asset: string) => recent.filter((p) => p.asset === asset && now() - p.at < MIRROR_LAG_MS).reduce((n, p) => n + p.amount, 0n);
  return {
    async refuse(asset, amount) {
      const limit = limits[asset];
      if (limit === undefined || !/^\d+$/.test(limit)) return `daily limit: no limit is set for asset ${asset}, so nothing is paid in it`;
      if (!/^\d+$/.test(amount)) return `daily limit: the amount "${amount}" is not a whole number`;
      let total: bigint;
      try { total = await spent(asset); } catch (e) { return `daily limit: could not read the last 24 hours of spending from Hedera (${(e as Error).message.slice(0, 120)})`; }
      const after = total + pending(asset) + BigInt(amount);
      return after > BigInt(limit) ? `daily limit: this would bring the last 24 hours to ${after} of asset ${asset}, above the limit of ${limit}` : null;
    },
    signed(asset, amount) { if (/^\d+$/.test(amount)) recent.push({ asset, amount: BigInt(amount), at: now() }); },
    async status(asset) { return { asset, limit: limits[asset] ?? "0", spentLast24h: String((await spent(asset)) + pending(asset)) }; },
  };
}

/**
 * The gate for one Hedera account, with its total read from the mirror node. The total is read at most once every
 * few seconds per asset, so a burst of requests to the service cannot become a burst on the mirror node. Payments
 * signed in between are still counted, because the gate adds them on top itself.
 */
export function hederaGate(mirrorUrl: string, account: string, limits: Record<string, string>, own: string[] = [], fetchImpl: typeof fetch = fetch): DailyGate {
  const cache = new Map<string, { at: number; total: Promise<bigint> }>();
  return dailyGate(limits, (asset) => {
    const hit = cache.get(asset);
    if (hit && Date.now() - hit.at < 5_000) return hit.total;
    const total = spentSince(mirrorUrl, account, asset, Date.now() - DAY_MS, own, fetchImpl);
    cache.set(asset, { at: Date.now(), total });
    total.catch(() => cache.delete(asset)); // a failed read is not kept: the next payment asks again
    return total;
  });
}
