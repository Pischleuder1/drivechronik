import {
  MAX_TESLA_INVOICE_PDF_BYTES,
} from "./teslaInvoicePdf";

export class TeslaInvoiceRequestError extends Error {
  constructor(
    message: string,
    public readonly status = 400,
  ) {
    super(message);
    this.name = "TeslaInvoiceRequestError";
  }
}

export function parseInvoiceChargeId(
  value: string | null,
): number | undefined {
  if (value === null) {
    return undefined;
  }

  if (!/^[1-9]\d*$/.test(value)) {
    throw new TeslaInvoiceRequestError(
      "Ungültige Ladevorgangs-ID.",
    );
  }

  const id = Number(value);

  if (!Number.isSafeInteger(id)) {
    throw new TeslaInvoiceRequestError(
      "Ungültige Ladevorgangs-ID.",
    );
  }

  return id;
}

export async function readTeslaInvoiceRequest(
  request: Request,
): Promise<Buffer> {
  const contentType = request.headers
    .get("content-type")
    ?.split(";")[0]
    ?.trim()
    .toLowerCase();

  if (contentType !== "application/pdf") {
    throw new TeslaInvoiceRequestError(
      "Bitte eine PDF-Rechnung auswählen.",
      415,
    );
  }

  const lengthHeader =
    request.headers.get("content-length");

  if (lengthHeader !== null) {
    if (!/^\d+$/.test(lengthHeader)) {
      throw new TeslaInvoiceRequestError(
        "Ungültige Dateigröße.",
      );
    }

    if (
      Number(lengthHeader) >
      MAX_TESLA_INVOICE_PDF_BYTES
    ) {
      throw new TeslaInvoiceRequestError(
        "PDF-Datei ist größer als 5 MB.",
        413,
      );
    }
  }

  if (!request.body) {
    throw new TeslaInvoiceRequestError(
      "Keine PDF-Datei erhalten.",
    );
  }

  const reader = request.body.getReader();

  const chunks: Buffer[] = [];

  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) {
        break;
      }

      if (!value) {
        continue;
      }

      total += value.byteLength;

      // Limit auch ohne Content-Length erzwingen.
      if (total > MAX_TESLA_INVOICE_PDF_BYTES) {
        await reader.cancel();

        throw new TeslaInvoiceRequestError(
          "PDF-Datei ist größer als 5 MB.",
          413,
        );
      }

      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }

  if (total === 0) {
    throw new TeslaInvoiceRequestError(
      "PDF-Datei ist leer.",
    );
  }

  return Buffer.concat(chunks, total);
}
