// Typed same-origin client for the Fastify API, proxied by next.config.ts.
// Docs/engineering/CONVENTIONS.md: clients switch on `error.code`, never `message`.

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseErrorBody(value: unknown): { code: string; message: string; details?: Record<string, unknown> } {
  if (isRecord(value) && isRecord(value.error)) {
    const body = value.error;
    return {
      code: typeof body.code === "string" ? body.code : "INTERNAL_ERROR",
      message: typeof body.message === "string" ? body.message : "Something went wrong",
      ...(isRecord(body.details) ? { details: body.details } : {}),
    };
  }
  return { code: "INTERNAL_ERROR", message: "Something went wrong" };
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown> | undefined;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }

  fieldError(field: string): string | null {
    const fieldErrors = this.details?.fieldErrors;
    if (!isRecord(fieldErrors)) return null;
    const messages = fieldErrors[field];
    return Array.isArray(messages) && typeof messages[0] === "string" ? messages[0] : null;
  }
}

export interface ApiRequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
}

export async function apiFetch<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const { method = "GET", body, signal } = options;
  const headers = new Headers({ Accept: "application/json" });
  if (body !== undefined) headers.set("Content-Type", "application/json");

  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: "same-origin",
      headers,
      cache: "no-store",
      signal,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError(0, "SERVICE_UNAVAILABLE", "Can't reach the server. Check your connection and try again.");
  }

  if (response.status === 204) return undefined as T;

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text) as unknown;
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const parsed = parseErrorBody(payload);
    throw new ApiError(response.status, parsed.code, parsed.message, parsed.details);
  }
  return payload as T;
}

export function errorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return "Something went wrong. Please try again.";
  if (error.code === "VALIDATION_FAILED") {
    const fieldErrors = error.details?.fieldErrors;
    if (isRecord(fieldErrors)) {
      for (const messages of Object.values(fieldErrors)) {
        if (Array.isArray(messages) && typeof messages[0] === "string") return messages[0];
      }
    }
  }
  return error.message;
}

export function isUnauthenticated(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}
