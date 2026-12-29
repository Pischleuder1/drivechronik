import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";

import {
  providerPdfInvoices,
} from "@drivechronik/db";

import { db } from "../../../../lib/db";
import {
  validateSession,
} from "../../../../lib/auth/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

const privateHeaders = {
  "Cache-Control": "private, no-store",
};

export async function GET(
  request: Request,
  context: RouteContext,
) {
  const user = await validateSession();

  if (!user) {
    return NextResponse.json(
      { error: "Nicht angemeldet." },
      { status: 401, headers: privateHeaders },
    );
  }

  const { id } = await context.params;

  if (
    !/^[1-9]\d*$/.test(id) ||
    !Number.isSafeInteger(Number(id))
  ) {
    return NextResponse.json(
      { error: "Ungültige Rechnungs-ID." },
      { status: 400, headers: privateHeaders },
    );
  }

  try {
    const rows = await db
      .select({
        issuer: providerPdfInvoices.issuer,
        invoiceNumber: providerPdfInvoices.invoiceNumber,
        pdfContent: providerPdfInvoices.pdfContent,
        pdfSha256: providerPdfInvoices.pdfSha256,
        pdfSizeBytes: providerPdfInvoices.pdfSizeBytes,
      })
      .from(providerPdfInvoices)
      .where(eq(providerPdfInvoices.id, Number(id)))
      .limit(1);

    const invoice = rows[0];

    if (!invoice) {
      return NextResponse.json(
        { error: "Rechnung nicht gefunden." },
        { status: 404, headers: privateHeaders },
      );
    }

    const body = new Uint8Array(invoice.pdfContent);
    const download =
      new URL(request.url).searchParams.get("download") === "1";

    const safeIssuer = invoice.issuer
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .slice(0, 40);
    const safeNumber = invoice.invoiceNumber
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .slice(0, 80);

    return new Response(body.buffer, {
      headers: {
        ...privateHeaders,
        "Content-Type": "application/pdf",
        "Content-Disposition":
          `${download ? "attachment" : "inline"}; ` +
          `filename="${safeIssuer}-${safeNumber}.pdf"`,
        "Content-Length": String(body.byteLength),
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy":
          "sandbox; default-src 'none'; frame-ancestors 'none'",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Rechnung konnte nicht gelesen werden." },
      { status: 500, headers: privateHeaders },
    );
  }
}
