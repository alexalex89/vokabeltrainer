import { badRequest, notFound, parseBody, serverError, type RouteParams } from "@/lib/api";
import { parseLexemeConfirmation } from "@/lib/latin/grammar-api";
import { confirmLexeme } from "@/lib/latin/lexemes";
import { NextRequest, NextResponse } from "next/server";

/**
 * Bestätigt ein unsicheres Latein-Wort für den Formentrainer (ALE-101, nur Admin, siehe proxy.ts): Paradigma, Stamm
 * (sonst Vorschlag) und Flags. Danach kommt es in Übungen; nach einer Änderung der Vokabel ist es wieder unsicher.
 */
export async function PUT(req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  const body = await parseBody(req);
  if (body instanceof NextResponse) return body;
  const parsed = parseLexemeConfirmation(body);
  if (!parsed.ok) return badRequest(parsed.error);
  try {
    const result = await confirmLexeme(id, parsed.value);
    switch (result.status) {
      case "ok":
        return NextResponse.json(result.lexeme);
      case "no-vocab":
        return notFound();
      case "not-latin":
        return badRequest("Den Formentrainer gibt es nur für Latein.");
      case "invalid":
        return badRequest(result.error);
      case "not-unsure":
        return NextResponse.json(
          { error: "Conflict", details: "Das Wort ist nicht (mehr) unsicher. Bitte die Liste neu laden." },
          { status: 409 },
        );
    }
  } catch (error) {
    return serverError(error);
  }
}
