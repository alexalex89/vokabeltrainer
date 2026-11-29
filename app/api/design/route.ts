import { NextRequest, NextResponse } from "next/server";
import { badRequest, parseBody } from "@/lib/api";
import { COOKIE_MAX_AGE, DESIGNS, DESIGN_COOKIE, SOUND_COOKIE } from "@/lib/design";

/**
 * Speichert Design und Ton-Wahl (ALE-89) als Cookie vom Server. Safari/iOS (ITP) begrenzt per Skript gesetzte
 * Cookies auf 7 Tage, per Set-Cookie gesetzte nicht. Die Cookies geben keine Rechte, daher für alle erlaubt.
 */
export async function PUT(req: NextRequest) {
  const body = await parseBody(req);
  if (body instanceof NextResponse) return body;

  const design = body?.design;
  const sound = body?.sound;
  if (design !== undefined && !(DESIGNS as readonly unknown[]).includes(design)) return badRequest("design must be klassisch or bunt");
  if (sound !== undefined && typeof sound !== "boolean") return badRequest("sound must be a boolean");
  if (design === undefined && sound === undefined) return badRequest("design or sound is required");

  // Hinter dem Login-Proxy kommt die Anfrage per http an, das Original-Protokoll steht im Header
  const secure = req.nextUrl.protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";
  // Nicht httpOnly: die Werte sind nicht geheim, und der Rückfall im Client (document.cookie) muss sie überschreiben können
  const options = { path: "/", maxAge: COOKIE_MAX_AGE, sameSite: "lax" as const, secure };
  const res = new NextResponse(null, { status: 204 });
  if (design !== undefined) res.cookies.set(DESIGN_COOKIE, design, options);
  if (sound !== undefined) res.cookies.set(SOUND_COOKIE, sound ? "on" : "off", options);
  return res;
}
