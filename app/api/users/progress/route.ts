import { serverError } from "@/lib/api";
import { resetAll } from "@/lib/users";
import { NextResponse } from "next/server";

/** Setzt den Lernstand aller Benutzer zurück (nicht rückgängig zu machen; nur Admin, siehe proxy.ts). */
export async function DELETE() {
  try {
    await resetAll();
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return serverError(error);
  }
}
