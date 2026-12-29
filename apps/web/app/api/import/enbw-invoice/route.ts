import { NextResponse } from "next/server";

import {
  validateSession,
} from "../../../../lib/auth/session";

import {
  previewEnbwPdfInvoice,
  saveEnbwPdfInvoice,
  EnbwInvoiceStorageError,
} from "../../../../lib/enbwInvoiceStorage";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_PDF_BYTES = 5 * 1024 * 1024;

const privateHeaders = {
  "Cache-Control": "private, no-store",
};

class EnbwInvoiceRequestError extends Error {
  constructor(
    message: string,
    public readonly status = 400,
  ) {
    super(message);
    this.name = "EnbwInvoiceRequestError";
  }
}

async function readPdfRequest(
  request: Request,
): Promise<Buffer> {
  const contentType = request.headers
    .get("content-type")
    ?.split(";")[0]
    ?.trim()
    .toLowerCase();

  if (contentType !== "application/pdf") {
    throw new EnbwInvoiceRequestError(
      "Bitte eine PDF-Rechnung auswählen.",
      415,
    );
  }

  const contentLength =
    request.headers.get("content-length");

  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      throw new EnbwInvoiceRequestError(
        "Ungültige Dateigröße.",
      );
    }

    if (Number(contentLength) > MAX_PDF_BYTES) {
      throw new EnbwInvoiceRequestError(
        "Die PDF-Datei ist größer als 5 MB.",
        413,
      );
    }
  }

  if (!request.body) {
    throw new EnbwInvoiceRequestError(
      "Keine PDF-Datei erhalten.",
    );
  }

  const reader = request.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      total += value.byteLength;

      if (total > MAX_PDF_BYTES) {
        await reader.cancel();
        throw new EnbwInvoiceRequestError(
          "Die PDF-Datei ist größer als 5 MB.",
          413,
        );
      }

      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }

  if (total === 0) {
    throw new EnbwInvoiceRequestError(
      "Die PDF-Datei ist leer.",
    );
  }

  return Buffer.concat(chunks, total);
}

function parseConfirmedPartialLines(
  value: string | null,
): number[] {
  if (!value) return [];

  const entries = value.split(",");
  const result: number[] = [];

  for (const entry of entries) {
    if (!/^[1-9]\d*$/.test(entry)) {
      throw new EnbwInvoiceRequestError(
        "Ungültige Bestätigung für Rechnungspositionen.",
      );
    }

    const number = Number(entry);
    if (!Number.isSafeInteger(number)) {
      throw new EnbwInvoiceRequestError(
        "Ungültige Bestätigung für Rechnungspositionen.",
      );
    }

    result.push(number);
  }

  if (new Set(result).size !== result.length) {
    throw new EnbwInvoiceRequestError(
      "Rechnungspositionen wurden doppelt bestätigt.",
    );
  }

  return result;
}

function parseManualMatches(
  value: string | null,
): Record<number, number> {
  const result: Record<number, number> = {};
  if (!value) return result;

  for (const entry of value.split(",")) {
    const match = entry.match(/^([1-9]\\d*):([1-9]\\d*)$/);
    if (!match) {
      throw new EnbwInvoiceRequestError(
        "Ungültige manuelle Zuordnung.",
      );
    }

    const lineNumber = Number(match[1]);
    const chargeSessionId = Number(match[2]);

    if (
      !Number.isSafeInteger(lineNumber) ||
      !Number.isSafeInteger(chargeSessionId) ||
      lineNumber <= 0 ||
      chargeSessionId <= 0 ||
      lineNumber in result
    ) {
      throw new EnbwInvoiceRequestError(
        "Ungültige oder doppelte manuelle Zuordnung.",
      );
    }

    result[lineNumber] = chargeSessionId;
  }

  return result;
}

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

  if (
    request.headers.get("sec-fetch-site") ===
    "cross-site"
  ) {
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
      throw new EnbwInvoiceRequestError(
        "Ungültiger Importmodus.",
      );
    }

    const bytes = await readPdfRequest(request);

    if (mode === "preview") {
      const preview =
        await previewEnbwPdfInvoice(bytes);

      return NextResponse.json(
        {
          mode: "preview",
          ...preview,
        },
        {
          headers: privateHeaders,
        },
      );
    }

    const expectedSha256 =
      request.headers.get("x-invoice-sha256") ?? "";

    if (!/^[a-f0-9]{64}$/.test(expectedSha256)) {
      throw new EnbwInvoiceRequestError(
        "Bitte die Rechnung zunächst prüfen.",
      );
    }

    const confirmPartialLineNumbers =
      parseConfirmedPartialLines(
        url.searchParams.get("confirmPartialLines"),
      );

    const manualMatches = parseManualMatches(
      url.searchParams.get("manualMatches"),
    );

    const result = await saveEnbwPdfInvoice(
      bytes,
      {
        expectedSha256,
        confirmPartialLineNumbers,
        manualMatches,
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
      "EnBW-Rechnung konnte nicht verarbeitet werden.";

    if (error instanceof EnbwInvoiceRequestError) {
      status = error.status;
      message = error.message;
    } else if (error instanceof EnbwInvoiceStorageError) {
      status = 409;
      message = error.message;
    } else if (
      error instanceof Error &&
      error.message.startsWith("EnBW-PDF:")
    ) {
      status = 422;
      message = error.message;
    }

    return NextResponse.json(
      { error: message },
      {
        status,
        headers: privateHeaders,
      },
    );
  }
}
