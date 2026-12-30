// Creates the secrets the alerts need and saves them in .env.local, which git
// ignores. Run once: new keys would switch off everyone's alerts.

import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import * as webpush from "web-push";

const { publicKey, privateKey } = webpush.generateVAPIDKeys();
const lines = [
  `VAPID_PUBLIC_KEY=${publicKey}`,
  `VAPID_PRIVATE_KEY=${privateKey}`,
  `CRON_SECRET=${randomBytes(24).toString("hex")}`,
];
try {
  writeFileSync(".env.local", lines.join("\n") + "\n", { flag: "wx" });
  console.log("Saved to .env.local. Add the same three values to the Vercel project.");
} catch (err) {
  if (err.code !== "EEXIST") throw err;
  console.error(".env.local already exists, so nothing was changed.");
  process.exitCode = 1;
}
