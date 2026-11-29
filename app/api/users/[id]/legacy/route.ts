import { badRequest, notFound, serverError, type RouteParams } from "@/lib/api";
import { assignLegacy } from "@/lib/users";
import { NextRequest, NextResponse } from "next/server";

/** Ordnet den bisherigen gemeinsamen Lernstand (Platzhalter) diesem Benutzer zu (nur Admin, siehe proxy.ts). */
export async function POST(_req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  try {
    const result = await assignLegacy(id);
    switch (result) {
      case "ok":
        return new NextResponse(null, { status: 204 });
      case "no-legacy":
        return NextResponse.json({ error: "Not found", details: "Es gibt keinen bisherigen Lernstand mehr zum Zuordnen." }, { status: 404 });
      case "no-user":
        return notFound();
      case "is-legacy":
        return badRequest("Der bisherige Lernstand kann nicht sich selbst zugeordnet werden.");
      case "has-progress":
        return NextResponse.json(
          { error: "Conflict", details: "Dieser Benutzer hat schon einen eigenen Lernstand. Setze ihn erst zurück, dann kannst du zuordnen." },
          { status: 409 },
        );
    }
  } catch (error) {
    return serverError(error);
  }
}
