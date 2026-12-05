// The board's books are plain JavaScript served to the browser, so this test is JavaScript too.
import { describe, expect, it } from "vitest";
import { books, feesPaid } from "../web/books.js";

const AGENT = "0.0.500001", DEV = "0.0.500002", FIXTURE = "0.0.500003", FAUCET = "0.0.11920";
const CUSTOMER = "0.0.600001", SELLER = "0.0.600002", THEIR_FEE_PAYER = "0.0.700001", USDC = "0.0.429274", OTHER_TOKEN = "0.0.999999";
const o = { agent: AGENT, own: [DEV, FIXTURE], capital: [FAUCET], token: USDC };
const HBAR = 100_000_000;

let n = 0;
/** One transaction as the mirror node returns it. The network fee is paid by `payer` and lands on system accounts. */
const tx = (payer, moves, { fee = 50_000, result = "SUCCESS", tokens } = {}) => {
  const transfers = [...moves.map(([account, amount]) => ({ account, amount })), { account: payer, amount: -fee }, { account: "0.0.3", amount: 2_000 }, { account: "0.0.98", amount: fee - 2_000 }];
  return { transaction_id: `${payer}-1796400000-${String(++n).padStart(9, "0")}`, result, charged_tx_fee: fee, transfers: result === "SUCCESS" ? transfers : transfers.slice(-3), token_transfers: tokens?.map(([account, amount, token_id = USDC]) => ({ account, amount, token_id })) };
};

describe("books: what the agent earned and spent, from its transactions", () => {
  it("counts a customer's x402 payment as earned, and not the facilitator's fee", () => {
    const b = books([tx(THEIR_FEE_PAYER, [[CUSTOMER, -HBAR], [AGENT, HBAR]])], o);
    expect(b.earned).toEqual({ hbar: HBAR, token: 0 });
    expect(b.spent).toEqual({ hbar: 0, token: 0 });
    expect(b.fees).toBe(0);
    expect(b.parties).toEqual([{ account: CUSTOMER, in: { hbar: HBAR, token: 0 }, out: { hbar: 0, token: 0 } }]);
  });
  it("counts a payment to an outside seller as spent", () => {
    const b = books([tx(THEIR_FEE_PAYER, [[AGENT, -10_000_000], [SELLER, 10_000_000]])], o);
    expect(b.spent.hbar).toBe(10_000_000);
    expect(b.earned.hbar).toBe(0);
    expect(b.parties[0]).toMatchObject({ account: SELLER, out: { hbar: 10_000_000 } });
  });
  it("money from our own accounts is not income, and money to them is not a cost", () => {
    const b = books([tx(DEV, [[DEV, -5 * HBAR], [AGENT, 5 * HBAR]]), tx(THEIR_FEE_PAYER, [[AGENT, -1_000_000], [FIXTURE, 1_000_000]])], o);
    expect(b.earned.hbar).toBe(0);
    expect(b.spent.hbar).toBe(0);
    expect(b.ownIn.hbar).toBe(5 * HBAR);
    expect(b.ownOut.hbar).toBe(1_000_000);
    expect(b.parties).toEqual([]);
  });
  it("a network fee the agent paid itself is a fee, not a payment to anybody", () => {
    const b = books([tx(AGENT, [], { fee: 1_000_000 })], o); // an HCS message: only the fee moves
    expect(b.fees).toBe(1_000_000);
    expect(b.spent.hbar).toBe(0);
    expect(b.parties).toEqual([]);
  });
  it("when the agent pays the fee and sends money in one transaction, the two are kept apart", () => {
    const b = books([tx(AGENT, [[AGENT, -20_000_000], [SELLER, 20_000_000]], { fee: 70_000 })], o);
    expect(b.spent.hbar).toBe(20_000_000);
    expect(b.fees).toBe(70_000);
  });
  it("a failed transaction moves nothing but still costs its fee", () => {
    const b = books([tx(AGENT, [[AGENT, -HBAR], [SELLER, HBAR]], { fee: 60_000, result: "INSUFFICIENT_PAYER_BALANCE" })], o);
    expect(b.spent.hbar).toBe(0);
    expect(b.fees).toBe(60_000);
  });
  it("follows the one token it is told to: faucet money is funding, a seller payment is spent, other tokens are ignored", () => {
    const b = books([
      tx(FAUCET, [], { tokens: [[FAUCET, -20_000_000], [AGENT, 20_000_000]] }),
      tx(THEIR_FEE_PAYER, [], { tokens: [[AGENT, -10_000], [SELLER, 10_000]] }),
      tx(THEIR_FEE_PAYER, [], { tokens: [[AGENT, -7, OTHER_TOKEN], [SELLER, 7, OTHER_TOKEN]] }),
    ], o);
    expect(b.capital.token).toBe(20_000_000);
    expect(b.earned.token).toBe(0);
    expect(b.spent.token).toBe(10_000);
  });
  it("a reward from Hedera itself is not income", () => {
    const b = books([{ transaction_id: `${CUSTOMER}-1796400000-000000999`, result: "SUCCESS", charged_tx_fee: 0, transfers: [{ account: "0.0.800", amount: -123 }, { account: AGENT, amount: 123 }] }], o);
    expect(b.earned.hbar).toBe(0);
    expect(b.capital.hbar).toBe(123);
  });
  it("shows both directions for an account that is a customer and a seller we tested", () => {
    const b = books([tx(THEIR_FEE_PAYER, [[CUSTOMER, -HBAR], [AGENT, HBAR]]), tx(THEIR_FEE_PAYER, [[AGENT, -10_000_000], [CUSTOMER, 10_000_000]])], o);
    expect(b.parties).toEqual([{ account: CUSTOMER, in: { hbar: HBAR, token: 0 }, out: { hbar: 10_000_000, token: 0 } }]);
    expect(b.earned.hbar - b.spent.hbar).toBe(90_000_000);
  });
  it("money that left for no account we can name is still counted as spent", () => {
    const b = books([{ transaction_id: `${THEIR_FEE_PAYER}-1796400000-000000998`, result: "SUCCESS", charged_tx_fee: 0, transfers: [{ account: AGENT, amount: -500 }, { account: "0.0.98", amount: 500 }] }], o);
    expect(b.spent.hbar).toBe(500);
    expect(b.parties[0].account).toBe("unknown");
  });
});

describe("books: one line for every payment from or to an outside account", () => {
  it("lists income and spending with the transaction each came from, and nothing else", () => {
    const paid = tx(THEIR_FEE_PAYER, [[CUSTOMER, -HBAR], [AGENT, HBAR]]), bought = tx(THEIR_FEE_PAYER, [], { tokens: [[AGENT, -10_000], [SELLER, 10_000]] });
    paid.consensus_timestamp = "1796400010.000000001"; bought.consensus_timestamp = "1796400020.000000002";
    const b = books([paid, bought, tx(DEV, [[DEV, -5 * HBAR], [AGENT, 5 * HBAR]]), tx(AGENT, [], { fee: 1_000_000 }), tx(FAUCET, [], { tokens: [[FAUCET, -20_000_000], [AGENT, 20_000_000]] })], o);
    expect(b.lines).toEqual([
      { tx: paid.transaction_id, at: "1796400010.000000001", account: CUSTOMER, unit: "hbar", amount: HBAR },
      { tx: bought.transaction_id, at: "1796400020.000000002", account: SELLER, unit: "token", amount: -10_000 },
    ]);
  });
  it("the lines add up to what was earned and spent", () => {
    const b = books([tx(THEIR_FEE_PAYER, [[CUSTOMER, -HBAR], [AGENT, HBAR]]), tx(AGENT, [[AGENT, -20_000_000], [SELLER, 20_000_000]], { fee: 70_000 }), tx(THEIR_FEE_PAYER, [[AGENT, -10_000_000], [CUSTOMER, 10_000_000]]),
      tx(AGENT, [[AGENT, -HBAR], [SELLER, HBAR]], { result: "INSUFFICIENT_PAYER_BALANCE" })], o);
    const sum = (sign) => b.lines.filter((l) => l.unit === "hbar" && Math.sign(l.amount) === sign).reduce((n, l) => n + l.amount, 0);
    expect(sum(1)).toBe(b.earned.hbar);
    expect(-sum(-1)).toBe(b.spent.hbar);
    expect(b.lines).toHaveLength(3); // the failed transaction moved nothing
  });
});

describe("feesPaid: network fees an account paid", () => {
  it("adds up only the transactions that account paid for, failed ones included", () => {
    const txs = [tx(AGENT, [], { fee: 100 }), tx(AGENT, [], { fee: 30, result: "BUSY" }), tx(THEIR_FEE_PAYER, [[CUSTOMER, -HBAR], [AGENT, HBAR]], { fee: 999 })];
    expect(feesPaid(txs, AGENT)).toBe(130);
    expect(feesPaid(txs, THEIR_FEE_PAYER)).toBe(999);
  });
});
