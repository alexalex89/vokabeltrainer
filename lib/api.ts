import { NextRequest, NextResponse } from "next/server";

export type RouteParams<T extends Record<string, string> = { id: string }> = { params: Promise<T> };

export function badRequest(details: string) {
  return NextResponse.json({ error: "Validation error", details }, { status: 400 });
}

/** `details` (optional) zeigt lib/client.ts als Meldung an. */
export function notFound(details?: string) {
  return NextResponse.json(details ? { error: "Not found", details } : { error: "Not found" }, { status: 404 });
}

export function serverError(error: unknown) {
  console.error("API error:", error);
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function parseBody(req: NextRequest): Promise<any> {
  try {
    return await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
}

export function requiredString(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

export function payloadTooLarge(details: string) {
  return NextResponse.json({ error: "Payload too large", details }, { status: 413 });
}

/** Prüft den Content-Length-Header, bevor der Body gelesen wird. */
export function exceedsContentLength(req: NextRequest, maxBytes: number): boolean {
  const length = Number(req.headers.get("content-length"));
  return Number.isFinite(length) && length > maxBytes;
}

/** Prisma "Record to update/delete not found". */
export function isNotFoundError(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: string }).code === "P2025";
}
