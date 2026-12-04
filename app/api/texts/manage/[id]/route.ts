import { badRequest, isNotFoundError, notFound, parseBody, serverError, type RouteParams } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { parseStatus, setTextStatus } from "@/lib/latin/text-api";
import { NextRequest, NextResponse } from "next/server";

/** Freigeben (mit Neuprüfung, 409 bei Fehlern) oder zurück zum Entwurf (ALE-105, nur Admin). Body `{ status }`. */
export async function PATCH(req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  const body = await parseBody(req);
  if (body instanceof NextResponse) return body;
  const status = parseStatus(body);
  if (!status) return badRequest("status must be draft or released");
  try {
    const result = await setTextStatus(id, status);
    switch (result.status) {
      case "ok":
        return NextResponse.json({ status, check: result.check });
      case "not-found":
        return notFound();
      case "has-errors":
        return NextResponse.json({ error: "Conflict", details: "Der Text hat Prüffehler und kann nicht freigegeben werden.", check: result.check }, { status: 409 });
    }
  } catch (error) {
    return serverError(error);
  }
}

/** Verwirft einen Text. */
export async function DELETE(_req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  try {
    await prisma.latinText.delete({ where: { id } });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    if (isNotFoundError(error)) return notFound();
    return serverError(error);
  }
}
