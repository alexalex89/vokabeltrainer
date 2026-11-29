import { notFound, serverError, type RouteParams } from "@/lib/api";
import { resetUser } from "@/lib/users";
import { NextRequest, NextResponse } from "next/server";

/** Setzt den Lernstand eines Benutzers zurück (nicht rückgängig zu machen; nur Admin, siehe proxy.ts). */
export async function DELETE(_req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  try {
    return (await resetUser(id)) ? new NextResponse(null, { status: 204 }) : notFound();
  } catch (error) {
    return serverError(error);
  }
}
