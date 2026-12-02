import { enquiry } from "./enquiry.ts";
import { auth } from "./auth.ts";
import { studio } from "./studio.ts";
import { publicMedia, publication } from "./media.ts";
import { HttpError, json, privateHeaders, type Env } from "./env.ts";
const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url),
      path = url.pathname;
    try {
      // Never let alternate hosts or historical preview domains bypass the live gates.
      if (url.origin !== env.SITE_ORIGIN)
        return json({ message: "Not found." }, 404);
      if (path === "/api/enquiries") return await enquiry(request, env);
      if (path.startsWith("/api/auth/") || path === "/studio/auth/logout")
        return await auth(request, env);
      if (
        /^\/api\/(media|portfolio|project-media|thumbnails|photography)\//.test(
          path,
        )
      )
        return await publicMedia(request, env);
      if (path.startsWith("/studio")) {
        if (
          path === "/studio" ||
          path === "/studio/media" ||
          path === "/studio/photography" ||
          /^\/studio\/(?:preview|photography\/preview)\/[a-z0-9-]+$/.test(path)
        ) {
          if (request.method !== "GET" && request.method !== "HEAD")
            throw new HttpError(405, "Method not allowed.");
          const asset = await env.ASSETS.fetch(
            new Request(new URL("/studio-shell.html", url), request),
          );
          return new Response(asset.body, {
            status: asset.status,
            headers: {
              ...Object.fromEntries(asset.headers),
              ...privateHeaders,
            },
          });
        }
        return await studio(request, env);
      }
      if (path.startsWith("/work/")) {
        const part = path.split("/")[2];
        const slug = part?.replace(/\.(?:html|txt)$/, "");
        const indexPayload = part?.startsWith("__next.");
        if (
          slug &&
          !indexPayload &&
          !(await publication(env)).projects[slug]?.published
        )
          throw new HttpError(404, "Not found.");
      }
      if (path.startsWith("/api/")) throw new HttpError(404, "Not found.");
      const asset = await env.ASSETS.fetch(request);
      if (env.ENVIRONMENT === "staging") {
        const headers = new Headers(asset.headers);
        headers.set("X-Robots-Tag", "noindex, nofollow");
        return new Response(asset.body, { status: asset.status, headers });
      }
      return asset;
    } catch (error) {
      return json(
        {
          message:
            error instanceof HttpError
              ? error.message
              : "Service temporarily unavailable.",
        },
        error instanceof HttpError ? error.status : 503,
      );
    }
  },
};

export default worker;
