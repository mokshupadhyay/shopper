# Stop charging a buyer twice

## The problem
A buyer pays your x402 route. Your answer is lost before it arrives. The buyer cannot tell whether the payment worked, so it retries. If your seller treats the retry as a new request, the buyer pays twice for one thing.

## The fix
Give each buyer request an `Idempotency-Key`. Remember the answer you sent for that key. A retry with the same key gets the same answer instead of a second charge.

Three lines in Express, before the payment middleware:

```ts
import { idempotent } from "./seller-kit.js";
app.use(idempotent());
app.use(paymentMiddleware(/* ... */));
```

Only successful (2xx) responses are stored, so a 402 or an error is never replayed. The answer is stored only after the response has gone out, so a payment that fails to settle is not remembered as paid. Anyone who knows a key gets its stored answer, so buyers should use random keys. Requests without the header pass through unchanged.

## If you must not store answers
Sellers of private data (LLM answers, personal records) can use `paidOnce` instead. It keeps only a hash of the request and a counter, never the request or the answer. A retry with the same key and the same request skips the payment step and runs your route again:

```ts
import { paidOnce } from "./seller-kit.js";
app.post("/v1/chat", express.json(), paidOnce(paymentMiddleware(/* ... */)), handler);
```

The cost is yours: one free re-run per paid request, within ten minutes.

## The limit
The cache is in memory. It lives in one server process and is lost on restart. If you run several instances, they do not share it: use a shared store (for example Redis) so every instance sees the same keys.

## Check it
Ask Shopper for a re-test at https://shopper-service-xi.vercel.app. The test repeats the same request with the same Idempotency-Key and a fresh payment on offer, then reports whether you charged once or twice.
