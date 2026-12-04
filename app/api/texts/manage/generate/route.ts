import { badRequest, parseBody, serverError } from "@/lib/api";
import { generateCheckedText, parseSource } from "@/lib/latin/text-api";
import { TextGenerationError } from "@/lib/latin/text-ai";
import { NextRequest, NextResponse } from "next/server";

export const maxDuration = 120;

/** Erzeugt einen Lateintext mit der KI und prüft ihn (ALE-105, nur Admin). Speichert nichts. Body `{ textbookId, lessonIds }`. */
export async function POST(req: NextRequest) {
  const body = await parseBody(req);
  if (body instanceof NextResponse) return body;
  const parsed = parseSource(body);
  if (!parsed.ok) return badRequest(parsed.error);
  try {
    const result = await generateCheckedText(parsed.value);
    if (result.status === "load-error") return badRequest(result.error);
    const { content, check, model, unrestricted } = result;
    return NextResponse.json({ ...parsed.value, content, check, model, unrestricted });
  } catch (error) {
    if (error instanceof TextGenerationError) return NextResponse.json({ error: error.message }, { status: error.status });
    return serverError(error);
  }
}
