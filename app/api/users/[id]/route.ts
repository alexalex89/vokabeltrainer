import { badRequest, notFound, parseBody, serverError, type RouteParams } from "@/lib/api";
import { setUserClass, userDetail } from "@/lib/users";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Benutzer mit Klasse, allen Lektionen und Freigabestand (nur Admin, siehe proxy.ts). */
export async function GET(_req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  try {
    const user = await userDetail(id);
    return user ? NextResponse.json(user) : notFound();
  } catch (error) {
    return serverError(error);
  }
}

/** Ordnet den Benutzer einer Klasse zu (ALE-97): `{ classId: string | null }`. */
export async function PUT(req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  const body = await parseBody(req);
  if (body instanceof NextResponse) return body;
  const classId = body?.classId;
  if (classId !== null && (typeof classId !== "string" || !classId)) return badRequest("classId must be a class id or null");
  try {
    const result = await setUserClass(id, classId);
    if (result === "no-user") return notFound();
    if (result === "no-class") return notFound("Diese Klasse gibt es nicht mehr.");
    if (result === "is-legacy") return badRequest("Der bisherige Lernstand ist kein Benutzer und bekommt keine Klasse.");
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return serverError(error);
  }
}
