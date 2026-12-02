// Run with --env-file=.env.local. Values only go to Wrangler stdin; never stdout or Git.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
const secrets = {};
const allowed = process.argv.includes("--resend-only")
  ? ["RESEND_API_KEY", "CONTACT_FROM_EMAIL"]
  : [
      "RESEND_API_KEY",
      "CONTACT_FROM_EMAIL",
      "UPSTASH_REDIS_REST_URL",
      "UPSTASH_REDIS_REST_TOKEN",
    ];
for (const key of allowed)
  if (process.env[key]) secrets[key] = process.env[key];
secrets.RATE_LIMIT_SALT =
  process.env.RATE_LIMIT_SALT || randomBytes(32).toString("hex");
console.log("Configuring staging secrets:", Object.keys(secrets).join(", "));
const result = spawnSync(
  "./cloudflare/node_modules/.bin/wrangler",
  ["secret", "bulk", "--config", "cloudflare/wrangler.staging.jsonc"],
  {
    input: JSON.stringify(secrets),
    stdio: ["pipe", "inherit", "inherit"],
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
  },
);
process.exit(result.status ?? 1);
