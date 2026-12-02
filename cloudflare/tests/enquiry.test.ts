import { test } from "node:test";
import assert from "node:assert/strict";
import { enquiry } from "../worker/enquiry.ts";
import type { Env } from "../worker/env.ts";
const env = {
  SITE_ORIGIN: "https://wtrbmedia.co.uk",
  UPSTASH_REDIS_REST_URL: "https://limiter.example",
  UPSTASH_REDIS_REST_TOKEN: "mock",
  RATE_LIMIT_SALT: "mock-salt",
  RESEND_API_KEY: "mock",
  CONTACT_TO_EMAIL: "hello@example.test",
  CONTACT_FROM_EMAIL: "site@example.test",
} as Env;
const input = {
  name: "Test",
  email: "test@example.test",
  company: "",
  projectType: "Film production",
  budget: "Prefer to discuss",
  description: "A project <script>",
  privacy: true,
};
const request = (value: unknown, origin = env.SITE_ORIGIN) =>
  new Request(env.SITE_ORIGIN + "/api/enquiries", {
    method: "POST",
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      "CF-Connecting-IP": "192.0.2.1",
    },
    body: JSON.stringify(value),
  });
test("server validation and origin gate do not contact providers", async () => {
  let calls = 0;
  const f = (async () => {
    calls++;
    throw Error();
  }) as typeof fetch;
  assert.equal((await enquiry(request({}), env, f)).status, 422);
  await assert.rejects(() =>
    enquiry(request(input, "https://evil.test"), env, f),
  );
  assert.equal(calls, 0);
});
test("valid enquiry retains Reply-To, escaping, one notification, no acknowledgement", async () => {
  const calls: string[] = [];
  const f = (async (url, options) => {
    calls.push(String(url));
    if (String(url).includes("limiter"))
      return Response.json([{ result: 1 }, { result: 1 }]);
    const data = JSON.parse(String(options?.body));
    assert.equal(data.reply_to, "test@example.test");
    assert.ok(data.html.includes("&lt;script&gt;"));
    assert.equal(data.to.length, 1);
    return Response.json({ id: "mock" });
  }) as typeof fetch;
  assert.equal((await enquiry(request(input), env, f)).status, 200);
  assert.equal(calls.length, 2);
});
test("limiter and provider failures fail closed; honeypot sends nothing", async () => {
  const limit = (async () =>
    Response.json([{ result: 6 }, { result: 0 }])) as typeof fetch;
  assert.equal((await enquiry(request(input), env, limit)).status, 429);
  const down = (async () => {
    throw Error();
  }) as typeof fetch;
  assert.equal((await enquiry(request(input), env, down)).status, 503);
  assert.equal(
    (await enquiry(request({ ...input, website: "bot" }), env, down)).status,
    200,
  );
  const provider = (async (url) =>
    String(url).includes("limiter")
      ? Response.json([{ result: 1 }, { result: 1 }])
      : new Response("", { status: 429 })) as typeof fetch;
  assert.equal((await enquiry(request(input), env, provider)).status, 502);
});
