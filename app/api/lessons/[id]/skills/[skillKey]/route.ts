import { badRequest, notFound, serverError, type RouteParams } from "@/lib/api";
import { setLessonSkill } from "@/lib/latin/grammar-api";
import { isSkillKey } from "@/lib/latin/skills";
import { NextRequest, NextResponse } from "next/server";

type Params = RouteParams<{ id: string; skillKey: string }>;

async function set({ params }: Params, on: boolean) {
  const { id, skillKey } = await params;
  if (!isSkillKey(skillKey)) return badRequest("unknown skillKey");
  try {
    const result = await setLessonSkill(id, skillKey, on);
    if (result.status === "no-lesson") return notFound();
    if (result.status === "not-latin") return badRequest("Grammatik gibt es nur für Latein-Lektionen.");
    return NextResponse.json({ skills: result.skills });
  } catch (error) {
    return serverError(error);
  }
}

/** Hakt eine Fertigkeit für die Lektion an (ALE-100, nur Admin, siehe proxy.ts). Antwort: alle angehakten. */
export async function PUT(_req: NextRequest, ctx: Params) {
  return set(ctx, true);
}

/** Hakt eine Fertigkeit ab. Antwort: alle angehakten. */
export async function DELETE(_req: NextRequest, ctx: Params) {
  return set(ctx, false);
}
