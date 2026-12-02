import assert from "node:assert/strict";
import test from "node:test";
import { studioRedisConfig } from "./studio-redis-config.ts";
const prod = {
  NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "production",
  STUDIO_PROD_REDIS_REST_URL: "https://studio-prod.example.test", STUDIO_PROD_REDIS_REST_TOKEN: "prod-fixture",
  UPSTASH_REDIS_REST_URL: "https://enquiries.example.test", UPSTASH_REDIS_REST_TOKEN: "enquiries-fixture",
  STUDIO_DEV_REDIS_REST_URL: "https://studio-dev.example.test", STUDIO_DEV_REDIS_REST_TOKEN: "dev-fixture",
};
test("production selects only its dedicated pair and rejects known cross-environment credentials", () => {
  assert.deepEqual(studioRedisConfig(prod), { url: prod.STUDIO_PROD_REDIS_REST_URL, token: "prod-fixture", environment: "production" });
  for (const override of [
    { STUDIO_PROD_REDIS_REST_URL: undefined }, { STUDIO_PROD_REDIS_REST_TOKEN: undefined },
    { STUDIO_PROD_REDIS_REST_URL: prod.UPSTASH_REDIS_REST_URL + "/" },
    { STUDIO_PROD_REDIS_REST_TOKEN: prod.UPSTASH_REDIS_REST_TOKEN },
    { STUDIO_PROD_REDIS_REST_URL: prod.STUDIO_DEV_REDIS_REST_URL },
    { STUDIO_PROD_REDIS_REST_TOKEN: prod.STUDIO_DEV_REDIS_REST_TOKEN },
    { VERCEL_ENV: "preview" }, { VERCEL: undefined },
    { STUDIO_PROD_REDIS_REST_URL: "http://unsafe.test" },
  ]) assert.equal(studioRedisConfig({ ...prod, ...override }), null);
});
test("existing local development remains supported, explicit pairs cannot be mixed", () => {
  const dev = { NODE_ENV: "development", STUDIO_LOCAL_DEV: "1", STUDIO_ORIGIN: "http://localhost:3000", UPSTASH_REDIS_REST_URL: "https://dev.example.test", UPSTASH_REDIS_REST_TOKEN: "fixture" };
  assert.equal(studioRedisConfig(dev)?.environment, "development");
  assert.equal(studioRedisConfig({ ...dev, STUDIO_DEV_REDIS_REST_URL: "https://new.example.test" }), null);
  assert.equal(studioRedisConfig({ ...dev, STUDIO_DEV_REDIS_REST_URL: "https://new.example.test", STUDIO_DEV_REDIS_REST_TOKEN: "new" })?.token, "new");
  assert.equal(studioRedisConfig({ ...dev, NODE_ENV: "production" }), null);
});
