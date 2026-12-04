// An in-process x402 facilitator for Hedera: verifies the buyer's signed transfer, adds the fee payer's
// signature and submits it. Run by us so the demo does not depend on a third-party facilitator.
import { x402Facilitator } from "@x402/core/facilitator";
import type { FacilitatorClient } from "@x402/core/server";
import {
  AccountId, Client, PrivateKey, createHederaPreflightTransfer, createHederaSignAndSubmitTransaction,
  createHederaVerifyPayerSignature, type FacilitatorHederaSigner,
} from "@x402/hedera";
import { ExactHederaScheme } from "@x402/hedera/exact/facilitator";

export function localFacilitator(network: string, feePayer: string, feePayerKeyHex: string): FacilitatorClient {
  const key = PrivateKey.fromStringECDSA(feePayerKeyHex);
  const buildClient = (n: string) =>
    (n === "hedera:mainnet" ? Client.forMainnet() : Client.forTestnet()).setOperator(AccountId.fromString(feePayer), key);
  const signer: FacilitatorHederaSigner = {
    getAddresses: () => [feePayer],
    signAndSubmitTransaction: createHederaSignAndSubmitTransaction(buildClient, key),
    verifyPayerSignature: createHederaVerifyPayerSignature(),
    preflightTransfer: createHederaPreflightTransfer(),
  };
  // Concrete network, not "hedera:*": a resource server matches supported kinds by exact name.
  const f = new x402Facilitator().register([network as `${string}:${string}`], new ExactHederaScheme(signer, { aliasPolicy: "reject" }));
  return {
    verify: (p, r) => f.verify(p, r),
    settle: (p, r) => f.settle(p, r),
    getSupported: async () => f.getSupported() as Awaited<ReturnType<FacilitatorClient["getSupported"]>>,
  };
}
