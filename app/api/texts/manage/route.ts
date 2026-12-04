import { badRequest, exceedsContentLength, parseBody, payloadTooLarge, serverError } from "@/lib/api";
import { adminTexts, parseSaveText, saveText } from "@/lib/latin/text-api";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 256 * 1024;

/** Alle Lateintexte mit frischer Prüfung (ALE-105, nur Admin, siehe proxy.ts); `?textbookId=` filtert nach Buch. */
export async function GET(req: NextRequest) {
  try {
    return NextResponse.json({ texts: await adminTexts(req.nextUrl.searchParams.get("textbookId")) });
  } catch (error) {
    return serverError(error);
  }
}

/** Speichert einen (erzeugten) Text als Entwurf oder freigegeben. Freigeben nur ohne Prüffehler, sonst 409 mit Prüfergebnis. */
export async function POST(req: NextRequest) {
  if (exceedsContentLength(req, MAX_BODY_BYTES)) return payloadTooLarge("text is too large");
  const body = await parseBody(req);
  if (body instanceof NextResponse) return body;
  const parsed = parseSaveText(body);
  if (!parsed.ok) return badRequest(parsed.error);
  try {
    const result = await saveText(parsed.value);
    switch (result.status) {
      case "ok":
        return NextResponse.json({ id: result.id, check: result.check }, { status: 201 });
      case "load-error":
        return badRequest(result.error);
      case "has-errors":
        return NextResponse.json({ error: "Conflict", details: "Der Text hat Prüffehler und kann nicht freigegeben werden.", check: result.check }, { status: 409 });
    }
  } catch (error) {
    return serverError(error);
  }
}
