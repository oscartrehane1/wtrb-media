import NextAuth from "next-auth";
import GitHub from "next-auth/providers/github";
import { NextRequest, NextResponse } from "next/server";
import { cookieOptions, createStudioSession, rateStudioAuth, revokeStudioSession, sessionCookie, studioConfig, studioSession } from "@/lib/studio-auth";

const securityHeaders = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
  "Content-Security-Policy": "frame-ancestors 'none'",
};

async function handle(request: NextRequest) {
  const config = studioConfig();
  if (!config) return new Response(null, { status: 503, headers: securityHeaders });
  const url = new URL(request.url);
  const start = request.method === "POST" && url.pathname === "/api/auth/signin/github";
  const callback = request.method === "GET" && url.pathname === "/api/auth/callback/github";
  const signInPage = request.method === "GET" && url.pathname === "/api/auth/signin";
  if (!start && !callback && !signInPage) return new Response(null, { status: 404, headers: securityHeaders });
  if (url.origin !== config.origin || (!callback && url.search) || (start && request.headers.get("origin") !== config.origin)) {
    return new Response(null, { status: 403, headers: securityHeaders });
  }
  const studioUrl = config.origin + "/studio";
  const handoff: { session?: NonNullable<Awaited<ReturnType<typeof createStudioSession>>> } = {};
  try {
    if ((start || callback) && !(await rateStudioAuth(start ? "start" : "callback"))) {
      return new Response(null, { status: 429, headers: securityHeaders });
    }
    const { handlers } = NextAuth({
      basePath: "/api/auth",
      secret: config.secret,
      trustHost: true, // The request origin is checked above before invoking Auth.js.
      useSecureCookies: true,
      debug: false,
      logger: { error: () => {}, warn: () => {}, debug: () => {} },
      providers: [GitHub({
        clientId: config.clientId,
        clientSecret: config.clientSecret,
        checks: ["state", "pkce"],
        authorization: { params: { scope: "" } },
        // Auth.js's default GitHub userinfo also attempts an email lookup.
        userinfo: {
          url: "https://api.github.com/user",
          async request({ tokens }: { tokens: { access_token?: string } }) {
            if (!tokens.access_token) throw new Error("GitHub identity unavailable");
            const result = await fetch("https://api.github.com/user", {
              headers: { Authorization: `Bearer ${tokens.access_token}`, "User-Agent": "WtRB-Media-Studio" },
              cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000),
            });
            if (!result.ok) throw new Error("GitHub identity unavailable");
            return result.json();
          },
        },
      })],
      callbacks: {
        redirect: () => studioUrl,
        async signIn({ account, profile }) {
          if (!callback || account?.provider !== "github" || typeof profile?.id !== "number" ||
            !Number.isSafeInteger(profile.id) || String(profile.id) !== config.adminId) return false;
          const previous = await studioSession();
          if (previous) await revokeStudioSession(previous.token);
          handoff.session = (await createStudioSession(config, profile.id)) ?? undefined;
          // Returning a redirect stops Auth.js before it creates its own session.
          return handoff.session ? studioUrl : false;
        },
      },
    });
    if ((process.env.AUTH_URL ?? process.env.NEXTAUTH_URL) &&
        new URL((process.env.AUTH_URL ?? process.env.NEXTAUTH_URL)!).origin !== config.origin) {
      return new Response(null, { status: 503, headers: securityHeaders });
    }
    const result = await handlers[start ? "POST" : "GET"](request);
    const headers = new Headers(result.headers);
    for (const [key, value] of Object.entries(securityHeaders)) headers.set(key, value);
    if (signInPage) headers.set("Referrer-Policy", "same-origin");
    if (callback && !handoff.session) {
      // Do not expose provider error details or sensitive callback parameters.
      headers.set("Location", studioUrl + "?auth=unavailable");
      return new Response(null, { status: 303, headers });
    }
    const session = handoff.session;
    if (session && result.headers.get("Location") === studioUrl) {
      const cookie = new NextResponse();
      cookie.cookies.set(sessionCookie, session.token, { ...cookieOptions, maxAge: session.ttl });
      for (const value of cookie.headers.getSetCookie()) headers.append("Set-Cookie", value);
    }
    return new Response(result.body, { status: result.status, headers });
  } catch {
    return new Response("Studio sign-in unavailable.", { status: 503, headers: securityHeaders });
  }
}

export const GET = handle;
export const POST = handle;
