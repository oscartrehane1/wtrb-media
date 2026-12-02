import assert from "node:assert/strict";
import test from "node:test";
import { studioStorage } from "./studio-storage.ts";

function identity(changes = {}) {
  return "header." + Buffer.from(JSON.stringify({
    project: "wtrb-media-studio-dev", project_id: "prj_dev123", environment: "development",
    owner: "fixture", iss: "https://oidc.vercel.com/fixture", aud: "https://vercel.com/fixture",
    sub: "owner:fixture:project:wtrb-media-studio-dev:environment:development",
    exp: Math.floor(Date.now() / 1000) + 600, ...changes,
  })).toString("base64url") + ".fixture";
}
const development = {
  NODE_ENV: "development", STUDIO_LOCAL_DEV: "1", STUDIO_ORIGIN: "http://localhost:3000",
  STUDIO_DEV_BLOB_STORE_ID: "store_dev123", STUDIO_PRODUCTION_BLOB_STORE_ID: "store_prod456",
  STUDIO_DEV_VERCEL_PROJECT_ID: "prj_dev123", STUDIO_DEV_OIDC_TOKEN: identity(),
};

test("local Studio requires the isolated, unexpired development OIDC identity", () => {
  assert.deepEqual(studioStorage(development), { kind: "development", storeId: "store_dev123", oidcToken: development.STUDIO_DEV_OIDC_TOKEN });
  for (const override of [
    { STUDIO_LOCAL_DEV: undefined }, { VERCEL: "1" }, { VERCEL_OIDC_TOKEN: "fixture" },
    { BLOB_STORE_ID: "store_prod456" }, { BLOB_READ_WRITE_TOKEN: "fixture" },
    { STUDIO_PRODUCTION_BLOB_STORE_ID: undefined }, { STUDIO_DEV_OIDC_TOKEN: identity({ environment: "production" }) },
    { STUDIO_DEV_OIDC_TOKEN: identity({ exp: 1 }) }, { STUDIO_DEV_OIDC_TOKEN: identity({ project_id: "prj_other" }) },
    { STUDIO_DEV_BLOB_STORE_ID: "store_PROD456" },
    { STUDIO_DEV_OIDC_TOKEN: undefined }, { STUDIO_ORIGIN: "https://example.org" },
    { NODE_ENV: "production" },
  ]) assert.equal(studioStorage({ ...development, ...override }), null);
});

test("deployed Studio does not use local token and loopback production builds fail closed", () => {
  const env = { ...development, STUDIO_LOCAL_DEV: undefined, NODE_ENV: "production", STUDIO_ORIGIN: "https://example.org", VERCEL: "1", VERCEL_ENV: "production" };
  assert.equal(studioStorage(env), null);
  assert.equal(studioStorage({ ...env, BLOB_STORE_ID: "store_prod456" }), null);
  assert.equal(studioStorage({ ...env, VERCEL_ENV: "preview", BLOB_STORE_ID: "store_prod456" }), null);
  assert.equal(studioStorage({ ...env, VERCEL: undefined, BLOB_STORE_ID: "store_prod456" }), null);
  assert.equal(studioStorage({ ...env, STUDIO_ORIGIN: "https://localhost:3000", BLOB_STORE_ID: "store_prod456" }), null);
});
test("production uploads require the exact project, matching explicit store and no imported credentials", () => {
  const env = { NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "production",
    STUDIO_ORIGIN: "https://www.wtrbmedia.co.uk", VERCEL_PROJECT_ID: "prj_hqO0dxGooEESeZCgzdwAtg0AAOfn",
    BLOB_STORE_ID: "store_prod456", STUDIO_PROD_BLOB_STORE_ID: "store_prod456", STUDIO_DEV_BLOB_STORE_ID: "store_dev123" };
  assert.deepEqual(studioStorage(env), { kind: "production", storeId: "store_prod456" });
  for (const override of [{ VERCEL_PROJECT_ID: "prj_other" }, { STUDIO_PROD_BLOB_STORE_ID: "store_dev123" },
    { BLOB_STORE_ID: "store_other" }, { STUDIO_DEV_BLOB_STORE_ID: "store_prod456" }, { STUDIO_DEV_BLOB_STORE_ID: undefined },
    { BLOB_READ_WRITE_TOKEN: "fixture" }, { STUDIO_DEV_OIDC_TOKEN: "fixture" }, { VERCEL_ENV: "preview" }]) {
    assert.equal(studioStorage({ ...env, ...override }), null);
  }
});
