import { NextResponse } from "next/server";

import {
  validateSession,
} from "../../../../lib/auth/session";

import {
  previewTeslaPdfInvoice,
  saveTeslaPdfInvoice,
  TeslaInvoiceStorageError,
} from "../../../../lib/teslaInvoiceStorage";

import {
  parseInvoiceChargeId,
  readTeslaInvoiceRequest,
  TeslaInvoiceRequestError,
} from "../../../../lib/teslaInvoiceRequest";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const privateHeaders = {
  "Cache-Control": "private, no-store",
};

export async function POST(request: Request) {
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

  // Browserübergreifende Fremdseiten-Requests ablehnen.
  const fetchSite =
    request.headers.get("sec-fetch-site");

  if (fetchSite === "cross-site") {
    return NextResponse.json(
      { error: "Unzulässiger Importzugriff." },
      {
        status: 403,
        headers: privateHeaders,
      },
    );
  }

  try {
    const url = new URL(request.url);

    const mode =
      url.searchParams.get("mode") ?? "preview";

    if (mode !== "preview" && mode !== "import") {
      throw new TeslaInvoiceRequestError(
        "Ungültiger Importmodus.",
      );
    }

    const chargeSessionId = parseInvoiceChargeId(
      url.searchParams.get("chargeSessionId"),
    );

    const bytes =
      await readTeslaInvoiceRequest(request);

    if (mode === "preview") {
      const preview =
        await previewTeslaPdfInvoice(
          bytes,
          chargeSessionId,
        );

      // Die vollständige VIN verbleibt auf dem Server.
      const {
        vin: privateVin,
        ...invoice
      } = preview.invoice;

      return NextResponse.json(
        {
          mode: "preview",
          ...preview,
          invoice: {
            ...invoice,
            vinSuffix: privateVin.slice(-4),
          },
        },
        {
          headers: privateHeaders,
        },
      );
    }

    if (chargeSessionId === undefined) {
      throw new TeslaInvoiceRequestError(
        "Bitte einen Ladevorgang auswählen.",
      );
    }

    const expectedSha256 =
      request.headers.get("x-invoice-sha256") ?? "";

    if (!/^[a-f0-9]{64}$/.test(expectedSha256)) {
      throw new TeslaInvoiceRequestError(
        "Bitte die Rechnung zunächst prüfen.",
      );
    }

    const result = await saveTeslaPdfInvoice(
      bytes,
      {
        chargeSessionId,
        expectedSha256,

        confirmPartial:
          url.searchParams.get("confirmPartial") === "true",

        confirmAmbiguous:
          url.searchParams.get("confirmAmbiguous") === "true",

        createdBy: user.username,
      },
    );

    return NextResponse.json(
      {
        mode: "import",
        ...result,
      },
      {
        headers: privateHeaders,
      },
    );

  } catch (error) {
    let status = 500;

    let message =
      "Tesla-Rechnung konnte nicht verarbeitet werden.";

    if (error instanceof TeslaInvoiceRequestError) {
      status = error.status;
      message = error.message;

    } else if (error instanceof TeslaInvoiceStorageError) {
      status = 409;
      message = error.message;

    } else if (
      error instanceof Error &&
      error.message.startsWith("Tesla-PDF:")
    ) {
      status = 422;
      message = error.message;
    }

    // Keine SQL-Fehler, Rechnungsinhalte oder
    // personenbezogenen Daten an den Client ausgeben.
    return NextResponse.json(
      { error: message },
      {
        status,
        headers: privateHeaders,
      },
    );
  }
}
