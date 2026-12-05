// The agent's books, worked out from its account's transactions on the mirror node and not from our own log.
// Every amount is an integer in the smallest unit: tinybars for HBAR, the token's own smallest unit otherwise.

// Accounts below this number belong to Hedera itself (nodes, fee and reward accounts). They are never a customer.
const SYSTEM_BELOW = 1000;
const isSystem = (id) => Number(String(id).split(".")[2]) < SYSTEM_BELOW;
const payerOf = (t) => String(t.transaction_id).split("-")[0];

/** Network fees an account paid as the payer of a transaction. A failed transaction still costs its fee. */
export const feesPaid = (txs, account) => txs.reduce((n, t) => n + (payerOf(t) === account ? Number(t.charged_tx_fee || 0) : 0), 0);

/**
 * Sorts every movement of HBAR and of one token into: earned from outside accounts, spent on outside accounts,
 * moved between our own accounts, and funding that is not income (a faucet, or Hedera itself).
 * `o.own` are the accounts we control, `o.capital` the accounts whose payments are funding.
 * `lines` lists every payment from or to an outside account with its transaction id, so each one can be looked up.
 */
export function books(txs, o) {
  const own = new Set(o.own), capital = new Set(o.capital ?? []);
  const zero = () => ({ hbar: 0, token: 0 });
  const b = { earned: zero(), spent: zero(), ownIn: zero(), ownOut: zero(), capital: zero(), fees: feesPaid(txs, o.agent), parties: new Map(), lines: [] };
  const line = (t, account, unit, amount) => b.lines.push({ tx: t.transaction_id, at: t.consensus_timestamp, account, unit, amount });
  const party = (id) => { let p = b.parties.get(id); if (!p) b.parties.set(id, (p = { account: id, in: zero(), out: zero() })); return p; };

  const move = (t, list, unit, feeInList) => {
    const sums = new Map();
    for (const x of list) sums.set(x.account, (sums.get(x.account) ?? 0) + Number(x.amount));
    // The agent's own network fee sits in the same list as the money it moved. Take it out: it is counted as a fee.
    const me = (sums.get(o.agent) ?? 0) + feeInList;
    if (me === 0) return;
    const others = [...sums].filter(([a]) => a !== o.agent && !isSystem(a));
    if (me > 0) {
      // Received. The sender is the account that lost the most; a facilitator's fee payer only loses the fee.
      const from = others.filter(([, v]) => v < 0).sort((x, y) => x[1] - y[1])[0]?.[0];
      if (!from || capital.has(from)) b.capital[unit] += me; // no sender but Hedera itself (a reward), or a faucet
      else if (own.has(from)) b.ownIn[unit] += me;
      else { b.earned[unit] += me; party(from).in[unit] += me; line(t, from, unit, me); }
      return;
    }
    // Paid. Shared out over the accounts that gained, never more than the agent paid.
    let left = -me;
    for (const [to, v] of others.filter(([, v]) => v > 0).sort((x, y) => y[1] - x[1])) {
      const part = Math.min(v, left);
      if (part <= 0) break;
      left -= part;
      if (own.has(to)) b.ownOut[unit] += part;
      else { b.spent[unit] += part; party(to).out[unit] += part; line(t, to, unit, -part); }
    }
    // Anything that went to nobody we can name is still a cost, so the books never look better than the ledger.
    if (left > 0) { b.spent[unit] += left; party("unknown").out[unit] += left; line(t, "unknown", unit, -left); }
  };

  for (const t of txs) {
    if (t.result !== "SUCCESS") continue; // nothing moved; its fee is already in b.fees
    move(t, t.transfers ?? [], "hbar", payerOf(t) === o.agent ? Number(t.charged_tx_fee || 0) : 0);
    move(t, (t.token_transfers ?? []).filter((x) => x.token_id === o.token), "token", 0);
  }
  return { ...b, parties: [...b.parties.values()] };
}
