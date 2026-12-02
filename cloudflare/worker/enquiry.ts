import { parseEnquiry } from "../../src/lib/enquiry/validation.ts";
import { sendEnquiry } from "../../src/lib/enquiry/email.ts";
import { checkRateLimit } from "../../src/lib/enquiry/rate-limit.ts";
import { assertWrite, readBody, json, HttpError, type Env } from "./env.ts";
export async function enquiry(
  request: Request,
  env: Env,
  fetcher: typeof fetch = fetch,
) {
  assertWrite(request, env);
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return json({ message: "Invalid request." }, 415);
  let raw: unknown;
  try {
    raw = JSON.parse(await readBody(request, 16384));
  } catch (e) {
    if (e instanceof HttpError) throw e;
    return json({ message: "Invalid request." }, 400);
  }
  const { data, errors, valid } = parseEnquiry(raw);
  if (data.website) return json({ ok: true });
  if (!valid)
    return json({ message: "Check the highlighted fields.", errors }, 422);
  const ip = request.headers.get("cf-connecting-ip");
  if (!ip)
    return json({ message: "Enquiries unavailable. Please email us." }, 503);
  const limit = await checkRateLimit(ip, { environment: env, fetcher });
  if (limit.unavailable)
    return json({ message: "Unable to send this enquiry right now." }, 503);
  if (!limit.allowed) return json({ message: "Please try again later." }, 429);
  if (!env.RESEND_API_KEY || !env.CONTACT_TO_EMAIL || !env.CONTACT_FROM_EMAIL)
    return json({ message: "Email delivery is not configured." }, 503);
  try {
    const accepted = await sendEnquiry(
      data,
      {
        apiKey: env.RESEND_API_KEY,
        to: env.CONTACT_TO_EMAIL,
        from: env.CONTACT_FROM_EMAIL,
      },
      fetcher,
    );
    return accepted
      ? json({ ok: true })
      : json({ message: "Unable to send this enquiry." }, 502);
  } catch {
    return json({ message: "Unable to send this enquiry." }, 502);
  }
}
