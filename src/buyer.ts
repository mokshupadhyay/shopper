// Buyer side: a normal x402 fetch, plus the guard that checks Hedera before paying for the same request again.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { x402Client, wrapFetchWithPayment } from "@x402/fetch";
import { PrivateKey, Transaction, createClientHederaSigner, mirrorNodeUrlForNetwork } from "@x402/hedera";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import { mirrorFetcher, reconcileAll, requestKey, type FetchTx, type Verdict } from "./guard.js";
import type { DailyGate } from "./spend.js";

export interface Ledger { get(key: string): string[]; add(key: string, txId: string): void }

/** Local file ledger: request key -> transaction ids of payments already signed for it. */
export function fileLedger(path = ".guard-ledger.json"): Ledger {
  const read = (): Record<string, string[]> => (existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {});
  return {
    get: (k) => read()[k] ?? [],
    add: (k, tx) => { const all = read(); all[k] = [...(all[k] ?? []), tx]; writeFileSync(path, JSON.stringify(all, null, 1)); },
  };
}

/** The request being bought. Default is a plain GET; a JSON body makes it a POST. */
export interface PaidRequest { method?: string; body?: string; contentType?: string }

/** One more asset the buyer may pay in, with its own hard cap per payment (in the token's smallest unit). */
export interface AllowedAsset { asset: string; maxAmountPerPayment: string }

export interface Buyer {
  /** Plain x402 client: pays whenever the seller asks. */
  pay(url: string, idempotencyKey?: string, request?: PaidRequest): Promise<{ res: Response; txId?: string }>;
  /** Guarded: pays only if no earlier payment for this request settled or could still settle. */
  payGuarded(url: string): Promise<{ verdict: Verdict; res?: Response; txId?: string }>;
}

// The x402 payment-identifier extension. A seller that declares it tells one request from another by an id carried
// inside the payment, not by a header. An id is 16 to 128 letters, digits, "-" or "_".
export const PAYMENT_IDENTIFIER = "payment-identifier";
const validPaymentId = (id: string) => /^[a-zA-Z0-9_-]{16,128}$/.test(id);

/** Builds the fetch options for a request, so the unpaid and the paid call are byte-for-byte the same request. */
export function requestInit(request: PaidRequest = {}, idempotencyKey?: string): RequestInit {
  const headers: Record<string, string> = {};
  if (idempotencyKey) headers["idempotency-key"] = idempotencyKey;
  if (request.body !== undefined) headers["content-type"] = request.contentType ?? "application/json";
  return { method: request.method ?? (request.body !== undefined ? "POST" : "GET"), headers, ...(request.body !== undefined ? { body: request.body } : {}) };
}

export function createBuyer(o: { accountId: string; privateKey: string; network: string; ledger: Ledger; salt: string; fetchTx?: FetchTx; maxTinybarsPerPayment?: string; extraAssets?: AllowedAsset[]; daily?: DailyGate; fetch?: typeof fetch }): Buyer {
  const signer = createClientHederaSigner(o.accountId, PrivateKey.fromStringECDSA(o.privateKey), { network: o.network });
  // What the payment being made now is: its transaction id, and the guard's ledger key when it is to be recorded.
  // One buyer makes one payment at a time; two payments at once would share these.
  let lastTx: string | undefined, recordAs: string | undefined, paymentId: string | undefined;
  const network = o.network as `${string}:${string}`;
  // The client refuses any asset it was not told about. HBAR is always allowed; tokens only when listed. Each has a hard cap per payment.
  const client = x402Client.fromConfig({
    schemes: [{ network, client: new ExactHederaScheme(signer) }],
    spendControls: { allowedAssets: [{ network, asset: "0.0.0", maxAmountPerPayment: o.maxTinybarsPerPayment ?? "100000000" }, ...(o.extraAssets ?? []).map((a) => ({ network, ...a }))] },
  });
  // Daily limit, checked before anything is signed. A refusal stops the payment, so nothing is sent.
  const daily = o.daily;
  if (daily) client.onBeforePaymentCreation(async ({ selectedRequirements: r }) => {
    const why = await daily.refuse(r.asset, r.amount);
    return why ? { abort: true as const, reason: why } : undefined;
  });
  // The transaction id is fixed when the payment is signed, before anything is sent. It goes into the ledger here,
  // not when the answer comes back: an answer that never arrives (a timeout, a dropped connection, a crash) is the
  // case the guard exists for, and the next attempt must still find this id to ask Hedera about it.
  client.onAfterPaymentCreation(async ({ paymentPayload, selectedRequirements }) => {
    daily?.signed(selectedRequirements.asset, selectedRequirements.amount);
    const b64 = (paymentPayload.payload as { transaction?: string }).transaction;
    lastTx = b64 ? Transaction.fromBytes(Buffer.from(b64, "base64")).transactionId?.toString() : undefined;
    if (lastTx && recordAs) o.ledger.add(recordAs, lastTx);
  });
  // The idempotency key goes into the payment as well as into the header, when the seller declares the extension.
  // A retry is then "the same request" to a seller that looks at the header and to one that looks inside the payment.
  client.registerExtension({
    key: PAYMENT_IDENTIFIER,
    enrichPaymentPayload: async (payload, required) => {
      const declared = required.extensions?.[PAYMENT_IDENTIFIER];
      if (!paymentId || declared === null || typeof declared !== "object") return payload;
      const info = (declared as { info?: unknown }).info;
      return { ...payload, extensions: { ...payload.extensions, [PAYMENT_IDENTIFIER]: { ...declared, info: { ...(info !== null && typeof info === "object" ? info : {}), id: paymentId } } } };
    },
  });
  const paidFetch = wrapFetchWithPayment(o.fetch ?? fetch, client);
  const fetchTx = o.fetchTx ?? mirrorFetcher(mirrorNodeUrlForNetwork(o.network));

  // `record` = also write the payment into the guard's ledger under this key.
  const pay = async (url: string, key?: string, record = false, request: PaidRequest = {}) => {
    lastTx = undefined;
    recordAs = record ? key : undefined;
    paymentId = key && validPaymentId(key) ? key : undefined;
    try {
      const res = await paidFetch(url, requestInit(request, key));
      return { res, txId: lastTx };
    } finally { recordAs = undefined; paymentId = undefined; }
  };
  return {
    pay: (url, idempotencyKey, request) => pay(url, idempotencyKey, false, request),
    async payGuarded(url) {
      const key = requestKey(o.salt, "GET", url);
      const verdict = await reconcileAll(o.ledger.get(key), fetchTx);
      if (verdict.action !== "pay") return { verdict };
      return { verdict, ...(await pay(url, key, true)) };
    },
  };
}
