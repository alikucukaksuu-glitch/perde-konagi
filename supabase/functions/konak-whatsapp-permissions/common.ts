const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

export class RequestError extends Error {
  constructor(readonly status: number) { super("Invalid request"); }
}

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function readJson(req: Request, maxBytes: number) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type") ?? "")) {
    throw new RequestError(415);
  }
  if (!req.body || Number(req.headers.get("content-length")) > maxBytes) {
    throw new RequestError(req.body ? 413 : 400);
  }
  const reader = req.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let body = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        throw new RequestError(413);
      }
      body += decoder.decode(value, { stream: true });
    }
    const result = JSON.parse(body + decoder.decode());
    if (!result || Array.isArray(result) || typeof result !== "object") throw new RequestError(400);
    return result;
  } catch (error) {
    throw error instanceof RequestError ? error : new RequestError(400);
  } finally {
    reader.releaseLock();
  }
}

export async function rpc(name: string, args: Record<string, unknown>) {
  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new RequestError(503);
  }
  return await response.json();
}

export const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;

export async function verifyUser(token: string) {
  const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new RequestError(response.status >= 500 ? 503 : 401);
  }
  const { id } = await response.json();
  if (typeof id !== "string" || !uuid.test(id)) throw new RequestError(401);
  return id;
}

export function route(req: Request, prefix: string) {
  const path = new URL(req.url).pathname;
  const start = path.indexOf(`/${prefix}`);
  return start === -1 ? "" : path.slice(start + prefix.length + 1);
}

export function sendResult(result: {code: number; [key: string]: unknown}) {
  const { code, ...data } = result;
  return json(code >= 400 ? { error: errorName(code) } : data, code);
}

function errorName(status: number) {
  return ({
    400: "invalid_request", 401: "unauthenticated", 403: "forbidden", 404: "not_found",
    405: "method_not_allowed", 409: "conflict", 413: "payload_too_large",
    415: "unsupported_content_type", 503: "unavailable",
  } as Record<number, string>)[status] ?? "unavailable";
}

export function failure(error: unknown) {
  return sendResult({ code: error instanceof RequestError ? error.status : 503 });
}
