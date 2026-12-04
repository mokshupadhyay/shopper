// Entry point. Locally it listens on a port; on Vercel the exported Express app runs as a function.
import type { Express } from "express";
import { env } from "./env.js";
import { createService } from "./service.js";

const app: Express = createService({ allowLocalSellers: !process.env.VERCEL });
if (!process.env.VERCEL) {
  const port = Number(process.env.SERVICE_PORT ?? 4030);
  app.listen(port, () => console.log(`Shopper service on :${port}, test fee ${env.testFeeTinybars} tinybars`));
}
export default app;
