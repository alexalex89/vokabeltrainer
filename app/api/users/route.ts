import { serverError } from "@/lib/api";
import { listUsers } from "@/lib/users";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Alle Benutzer, die den Trainer schon genutzt haben, mit kurzer Übersicht (nur Admin, siehe proxy.ts). */
export async function GET() {
  try {
    return NextResponse.json(await listUsers());
  } catch (error) {
    return serverError(error);
  }
}
