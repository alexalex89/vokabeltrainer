import { prisma } from "@/lib/prisma";
import { badRequest, exceedsContentLength, notFound, payloadTooLarge, serverError } from "@/lib/api";
import { extractVocabsFromImage, PhotoImportError } from "@/lib/photo-import";
import { isLanguage } from "@/lib/types";
import { NextRequest, NextResponse } from "next/server";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
/** Formate, die die OpenAI-Vision-API annimmt. */
const SUPPORTED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
export const maxDuration = 120;

function isFile(v: FormDataEntryValue | null): v is File {
  return typeof v === "object" && v !== null && typeof (v as File).arrayBuffer === "function" && typeof (v as File).type === "string";
}

/** multipart: `image` (Datei) und `lessonId`. Gibt Entwürfe für die Prüfansicht zurück, speichert nichts. */
export async function POST(req: NextRequest) {
  // Etwas Spielraum für die multipart-Hülle und das lessonId-Feld.
  if (exceedsContentLength(req, MAX_IMAGE_BYTES + 64 * 1024)) return payloadTooLarge("image is too large (max. 10 MB)");

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return badRequest("multipart/form-data expected");
  }

  const image = form.get("image");
  const lessonId = form.get("lessonId");
  if (typeof lessonId !== "string" || !lessonId) return badRequest("lessonId is required");
  // Duck typing: `instanceof File` is unreliable across runtimes (undici vs. test environments).
  if (!isFile(image) || image.size === 0) return badRequest("image is required");
  if (!image.type.startsWith("image/")) return badRequest("image must be an image file");
  if (!SUPPORTED_TYPES.includes(image.type)) {
    return badRequest("Bildformat wird nicht unterstützt – bitte JPEG, PNG, WebP oder GIF verwenden (z. B. Kamera auf „Maximale Kompatibilität“ stellen).");
  }
  if (image.size > MAX_IMAGE_BYTES) return badRequest("image is too large (max. 10 MB)");

  try {
    const lesson = await prisma.lesson.findUnique({ where: { id: lessonId }, include: { textbook: true } });
    if (!lesson) return notFound();
    const language = lesson.textbook.language;
    if (!isLanguage(language)) return serverError(new Error(`invalid language ${language}`));

    const result = await extractVocabsFromImage({
      image: new Uint8Array(await image.arrayBuffer()),
      mimeType: image.type,
      language,
      layoutHint: lesson.textbook.layoutHint,
      apiKey: process.env.OPENAI_API_KEY,
      model: process.env.OPENAI_MODEL,
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof PhotoImportError) return NextResponse.json({ error: error.message }, { status: error.status });
    return serverError(error);
  }
}
