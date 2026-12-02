import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTypescript,
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", ".cloudflare-build/**", "cloudflare/dist/**", "cloudflare/node_modules/**", "cloudflare/.wrangler/**", "cloudflare/test-results/**"]),
]);
