import { BuilderError, runBuilder, signedInUser, type Attachment, type Caller, type ChatTurn } from "@/lib/ai-builder";

// A per-user cap so one account can't spend the whole AI allowance. Held in memory: it resets on
// restart and isn't shared between servers (AI-BUILDER.md#limits).
const PER_HOUR = Number(process.env.AI_HOURLY_LIMIT) || 30;
const used = new Map<string, number[]>();

const fail = (status: number, message: string) => Response.json({ error: { code: "AI_BUILDER", message } }, { status });

function turns(value: unknown): ChatTurn[] {
  if (!Array.isArray(value)) return [];
  return value.slice(-8).flatMap((turn: unknown) => {
    const { role, content } = (turn ?? {}) as { role?: unknown; content?: unknown };
    return (role === "user" || role === "assistant") && typeof content === "string" ? [{ role, content: content.slice(0, 400) }] : [];
  });
}

function images(value: unknown): Attachment[] {
  if (!Array.isArray(value)) return [];
  return value.slice(-6).flatMap((image: unknown) => {
    const { id, name } = (image ?? {}) as { id?: unknown; name?: unknown };
    return typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id) && typeof name === "string" ? [{ id, name: name.slice(0, 80) }] : [];
  });
}

export async function POST(request: Request) {
  const host = request.headers.get("host") ?? "";
  const origin = request.headers.get("origin") ?? "";
  // Tenant sites are same-site subdomains, so SameSite cookies alone don't stop them posting here.
  if (!URL.canParse(origin) || new URL(origin).host !== host) return fail(403, "Cross-origin request blocked");
  const caller: Caller = { cookie: request.headers.get("cookie") ?? "", host, origin, ip: request.headers.get("x-forwarded-for") ?? "" };

  const body = (await request.json().catch(() => null)) as { message?: unknown; history?: unknown; page?: unknown; images?: unknown } | null;
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (!message || message.length > 1000) return fail(400, "Type a message of up to 1000 characters.");

  try {
    const { id: userId, businessName } = await signedInUser(caller);
    const recent = (used.get(userId) ?? []).filter((time) => Date.now() - time < 3_600_000);
    if (recent.length >= PER_HOUR) return fail(429, "You've used this hour's AI messages. Try again later.");
    used.set(userId, [...recent, Date.now()]);
    return Response.json(await runBuilder(caller, businessName, message, turns(body?.history), typeof body?.page === "string" ? body.page : "", images(body?.images)));
  } catch (error) {
    if (error instanceof BuilderError) return fail(error.status, error.message);
    console.error("ai builder failed", error instanceof Error ? (error.stack ?? error.message) : error, error instanceof Error ? error.cause : "");
    return fail(502, "Something went wrong. Please try again.");
  }
}
