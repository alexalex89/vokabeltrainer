import { notFound, serverError, type RouteParams } from "@/lib/api";
import { userDetail } from "@/lib/users";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Benutzer mit allen Lektionen und Freigabestand (nur Admin, siehe proxy.ts). */
export async function GET(_req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  try {
    const user = await userDetail(id);
    return user ? NextResponse.json(user) : notFound();
  } catch (error) {
    return serverError(error);
  }
}
