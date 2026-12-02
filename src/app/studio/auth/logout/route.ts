import { NextResponse } from "next/server";
import { cookieOptions, revokeStudioSession, sessionCookie, studioConfig, studioSession } from "@/lib/studio-auth";

const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

export async function POST(request: Request) {
  const config = studioConfig();
  if (!config || request.headers.get("origin") !== config.origin) return new Response(null, { status: 403, headers });
  const session = await studioSession();
  if (!session) return new Response(null, { status: 401, headers });
  try {
    await revokeStudioSession(session.token);
    const response = NextResponse.redirect(new URL("/studio", config.origin), { status: 303, headers });
    response.cookies.set(sessionCookie, "", { ...cookieOptions, maxAge: 0 });
    return response;
  } catch {
    return new Response("Studio sign-out unavailable. Please try again.", { status: 503, headers });
  }
}
