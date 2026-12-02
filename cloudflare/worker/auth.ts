import {
  token,
  hex,
  sha256,
  readBody,
  assertWrite,
  HttpError,
  privateHeaders,
  type Env,
} from "./env.ts";
import { redis, throttle } from "./redis.ts";
export const sessionCookie = "__Host-wtrb-studio";
const cookies = (request: Request) =>
  Object.fromEntries(
    (request.headers.get("cookie") ?? "").split(";").map((part) => {
      const i = part.indexOf("=");
      return [part.slice(0, i).trim(), part.slice(i + 1)];
    }),
  );
function configured(env: Env) {
  return (
    env.AUTH_GITHUB_ID &&
    env.AUTH_GITHUB_SECRET &&
    env.AUTH_SECRET &&
    env.AUTH_SECRET.length >= 32 &&
    /^[1-9][0-9]*$/.test(env.STUDIO_GITHUB_ADMIN_ID ?? "") &&
    env.STUDIO_REDIS_REST_URL &&
    env.STUDIO_REDIS_REST_TOKEN
  );
}
const key = async (env: Env, kind: string, value: string) =>
  "cf:" +
  env.ENVIRONMENT +
  ":" +
  kind +
  ":" +
  hex(await sha256(env.AUTH_SECRET + ":" + value));
const cookie = (name: string, value: string, maxAge: number) =>
  `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
export async function session(request: Request, env: Env) {
  if (!configured(env)) return false;
  const value = cookies(request)[sessionCookie];
  if (!/^[\w-]{43}$/.test(value ?? "")) return false;
  try {
    const raw = await redis(env, ["GET", await key(env, "session", value)]);
    if (typeof raw !== "string") return false;
    const record = JSON.parse(raw);
    return (
      record.admin === env.STUDIO_GITHUB_ADMIN_ID &&
      record.client === env.AUTH_GITHUB_ID &&
      record.expires > Date.now()
    );
  } catch {
    return false;
  }
}
export async function requireSession(request: Request, env: Env) {
  if (!(await session(request, env)))
    throw new HttpError(401, "Sign in to Studio again.");
}
export async function auth(
  request: Request,
  env: Env,
  fetcher: typeof fetch = fetch,
) {
  const url = new URL(request.url);
  if (!configured(env) || url.origin !== env.SITE_ORIGIN)
    throw new HttpError(503, "Studio sign-in unavailable.");
  const headers = new Headers(privateHeaders);
  if (url.pathname === "/studio/auth/logout") {
    assertWrite(request, env);
    await requireSession(request, env);
    await redis(env, [
      "DEL",
      await key(env, "session", cookies(request)[sessionCookie]),
    ]);
    headers.set("Set-Cookie", cookie(sessionCookie, "", 0));
    headers.set("Location", "/studio");
    return new Response(null, { status: 303, headers });
  }
  if (
    url.pathname === "/api/auth/signin" &&
    request.method === "GET" &&
    !url.search
  ) {
    return new Response(
      '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Studio sign-in</title><form method="post" action="/api/auth/signin/github"><button>Continue with GitHub</button></form></html>',
      {
        headers: {
          ...privateHeaders,
          "Content-Type": "text/html; charset=utf-8",
        },
      },
    );
  }
  if (url.pathname === "/api/auth/signin/github") {
    assertWrite(request, env);
    await readBody(request, 2048).catch((e) => {
      if (e instanceof HttpError && e.message === "Missing request.") return "";
      throw e;
    });
    if (!(await throttle(env, "auth-start", 20, 60)))
      throw new HttpError(429, "Try again later.");
    const state = token(),
      verifier = token(),
      browser = token();
    await redis(env, [
      "SET",
      await key(env, "oauth", state),
      JSON.stringify({ verifier, browser }),
      "EX",
      600,
      "NX",
    ]);
    headers.append("Set-Cookie", cookie("__Host-wtrb-oauth", browser, 600));
    const login = new URL("https://github.com/login/oauth/authorize");
    login.search = new URLSearchParams({
      client_id: env.AUTH_GITHUB_ID!,
      redirect_uri: env.SITE_ORIGIN + "/api/auth/callback/github",
      state,
      scope: "",
      code_challenge: btoa(String.fromCharCode(...(await sha256(verifier))))
        .replaceAll("+", "-")
        .replaceAll("/", "_")
        .replaceAll("=", ""),
      code_challenge_method: "S256",
    }).toString();
    headers.set("Location", login.toString());
    return new Response(null, { status: 303, headers });
  }
  if (url.pathname !== "/api/auth/callback/github" || request.method !== "GET")
    throw new HttpError(404, "Not found.");
  headers.append("Set-Cookie", cookie("__Host-wtrb-oauth", "", 0));
  try {
    if (!(await throttle(env, "auth-callback", 20, 60))) throw Error();
    const state = url.searchParams.get("state"),
      code = url.searchParams.get("code");
    if (
      !state ||
      !/^[\w-]{43}$/.test(state) ||
      !code ||
      code.length > 256 ||
      url.searchParams.getAll("state").length !== 1 ||
      url.searchParams.getAll("code").length !== 1
    )
      throw Error();
    const saved = await redis(env, ["GETDEL", await key(env, "oauth", state)]);
    if (typeof saved !== "string") throw Error();
    const flow = JSON.parse(saved);
    if (!flow.browser || cookies(request)["__Host-wtrb-oauth"] !== flow.browser)
      throw Error();
    const exchange = await fetcher(
      "https://github.com/login/oauth/access_token",
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          client_id: env.AUTH_GITHUB_ID,
          client_secret: env.AUTH_GITHUB_SECRET,
          code,
          redirect_uri: env.SITE_ORIGIN + "/api/auth/callback/github",
          code_verifier: flow.verifier,
        }),
        redirect: "error",
        signal: AbortSignal.timeout(8000),
      },
    );
    const access = (await exchange.json()) as { access_token?: string };
    if (!exchange.ok || !access.access_token) throw Error();
    const who = await fetcher("https://api.github.com/user", {
      headers: {
        Authorization: `Bearer ${access.access_token}`,
        "User-Agent": "WtRB-Media-Studio",
        Accept: "application/vnd.github+json",
      },
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    const user = (await who.json()) as { id?: number };
    if (
      !who.ok ||
      !Number.isSafeInteger(user.id) ||
      String(user.id) !== env.STUDIO_GITHUB_ADMIN_ID
    )
      throw Error();
    const old = cookies(request)[sessionCookie];
    if (/^[\w-]{43}$/.test(old ?? ""))
      await redis(env, ["DEL", await key(env, "session", old)]);
    const value = token();
    if (
      (await redis(env, [
        "SET",
        await key(env, "session", value),
        JSON.stringify({
          admin: env.STUDIO_GITHUB_ADMIN_ID,
          client: env.AUTH_GITHUB_ID,
          expires: Date.now() + 3600000,
        }),
        "EX",
        3600,
        "NX",
      ])) !== "OK"
    )
      throw Error();
    headers.append("Set-Cookie", cookie(sessionCookie, value, 3600));
    headers.set("Location", "/studio");
  } catch {
    headers.set("Location", "/studio?auth=unavailable");
  }
  return new Response(null, { status: 303, headers });
}
