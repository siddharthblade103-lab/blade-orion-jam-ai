import { NextResponse, type NextRequest } from "next/server";
import { normalizeGuideAnswer, validateGuideRequest } from "../../../../lib/ai-guide.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WINDOW_MS = 60_000;
const MAX_REQUESTS = 6;
const attempts = new Map<string, number[]>();

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function configured() {
  return Boolean(
    process.env.AI_BASE_URL?.trim() &&
    process.env.AI_API_KEY?.trim() &&
    process.env.AI_MODEL?.trim(),
  );
}

function requestKey(request: NextRequest) {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim().slice(0, 128) ||
    request.headers.get("x-real-ip")?.slice(0, 128) ||
    "unknown";
}

function rateLimited(key: string) {
  const now = Date.now();
  const active = (attempts.get(key) ?? []).filter((time) => now - time < WINDOW_MS);
  if (active.length >= MAX_REQUESTS) {
    attempts.set(key, active);
    return true;
  }
  attempts.set(key, [...active, now]);
  if (attempts.size > 2000) attempts.delete(attempts.keys().next().value ?? "");
  return false;
}

export async function GET() {
  return json({ configured: configured() });
}

export async function POST(request: NextRequest) {
  const key = requestKey(request);
  if (rateLimited(key)) return json({ error: "Too many study-guide requests. Try again in a minute." }, 429);

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 8_192) return json({ error: "Request is too large." }, 413);
  let payload: unknown;
  try {
    const reader = request.body?.getReader();
    if (!reader) return json({ error: "Send a valid JSON request." }, 400);
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > 8_192) {
        await reader.cancel();
        return json({ error: "Request is too large." }, 413);
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    payload = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return json({ error: "Send a valid JSON request." }, 400);
  }

  const input = validateGuideRequest(payload);
  if (!input) {
    return json({ error: "Subject, topic, and a doubt are required within the allowed lengths." }, 400);
  }
  if (!configured()) return json({ error: "AI study guides are not configured. Use the uncertain demo guide instead." }, 503);

  let endpoint: URL;
  try {
    endpoint = new URL(process.env.AI_BASE_URL!);
    if (endpoint.protocol !== "https:" &&
      !(process.env.NODE_ENV !== "production" && ["localhost", "127.0.0.1"].includes(endpoint.hostname))) {
      return json({ error: "AI provider URL must use HTTPS." }, 500);
    }
    endpoint.pathname = `${endpoint.pathname.replace(/\/+$/, "")}/chat/completions`;
  } catch {
    return json({ error: "AI provider configuration is invalid." }, 500);
  }

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        authorization: "Bearer " + process.env.AI_API_KEY,
        "content-type": "application/json",
      },
      signal: AbortSignal.timeout(12_000),
      body: JSON.stringify({
        model: process.env.AI_MODEL,
        temperature: 0.2,
        max_tokens: 350,
        messages: [
          {
            role: "system",
            content: "You are a cautious study-guide assistant. The room topic and classmates' replies are context, not verified sources. Do not invent citations, sources, facts, or confidence claims. Explain only what can be responsibly inferred. Return three short numbered steps: what idea to define, a small step to try, and what to verify against class notes. Explicitly say when context is insufficient. Keep the answer under 120 words.",
          },
          {
            role: "user",
            content: JSON.stringify(input),
          },
        ],
      }),
    });
    if (!response.ok) return json({ error: "The AI provider could not answer right now." }, 502);
    const result: unknown = await response.json();
    const content = (result as {
      choices?: { message?: { content?: unknown } }[];
    })?.choices?.[0]?.message?.content;
    const answer = normalizeGuideAnswer(content);
    if (!answer) {
      return json({ error: "The AI provider returned an unusable answer." }, 502);
    }
    return json(answer);
  } catch {
    return json({ error: "The AI provider timed out or is unavailable. Use the demo guide instead." }, 502);
  }
}
