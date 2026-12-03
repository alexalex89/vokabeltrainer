import { badRequest, notFound, serverError, type RouteParams } from "@/lib/api";
import { lessonSkills } from "@/lib/latin/grammar-api";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Fertigkeiten, die eine Latein-Lektion einführt (ALE-100). Nur Admin (proxy.ts). */
export async function GET(_req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  try {
    const result = await lessonSkills(id);
    if (result.status === "no-lesson") return notFound();
    if (result.status === "not-latin") return badRequest("Grammatik gibt es nur für Latein-Lektionen.");
    return NextResponse.json({ skills: result.skills });
  } catch (error) {
    return serverError(error);
  }
}
