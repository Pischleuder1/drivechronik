import { NextResponse } from "next/server";

import { eq } from "drizzle-orm";

import {
  teslaPdfInvoices,
} from "@drivechronik/db";

import { db } from "../../../../lib/db";

import {
  validateSession,
} from "../../../../lib/auth/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{
    id: string;
  }>;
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
      {
        status: 401,
        headers: privateHeaders,
      },
    );
  }

  const { id } = await context.params;

  if (
    !/^[1-9]\d*$/.test(id) ||
    !Number.isSafeInteger(Number(id))
  ) {
    return NextResponse.json(
      { error: "Ungültige Rechnungs-ID." },
      {
        status: 400,
        headers: privateHeaders,
      },
    );
  }

  try {
    const rows = await db
      .select({
        invoiceNumber:
          teslaPdfInvoices.invoiceNumber,
        pdfContent:
          teslaPdfInvoices.pdfContent,
      })
      .from(teslaPdfInvoices)
      .where(
        eq(teslaPdfInvoices.id, Number(id)),
      )
      .limit(1);

    const invoice = rows[0];

    if (!invoice) {
      return NextResponse.json(
        { error: "Rechnung nicht gefunden." },
        {
          status: 404,
          headers: privateHeaders,
        },
      );
    }

    const filename =
      "Tesla-" +
      invoice.invoiceNumber
        .replace(/[^a-zA-Z0-9._-]/g, "_")
        .slice(0, 100) +
      ".pdf";

    const download =
      new URL(request.url)
        .searchParams.get("download") === "1";

    const disposition =
      download ? "attachment" : "inline";

    const body = new Uint8Array(
      invoice.pdfContent,
    );

    return new Response(
      body.buffer,
      {
        headers: {
          ...privateHeaders,

          "Content-Type": "application/pdf",

          "Content-Disposition":
            `${disposition}; filename="${filename}"`,

          "Content-Length":
            String(body.byteLength),

          "X-Content-Type-Options": "nosniff",

          "Content-Security-Policy":
            "sandbox; default-src 'none'; frame-ancestors 'none'",
        },
      },
    );

  } catch {
    return NextResponse.json(
      { error: "Rechnung konnte nicht gelesen werden." },
      {
        status: 500,
        headers: privateHeaders,
      },
    );
  }
}
