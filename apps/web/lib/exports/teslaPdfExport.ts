import { createHash } from "node:crypto";

export const MAX_TESLA_PDF_EXPORT_BYTES =
  128 * 1024 * 1024;

export class TeslaPdfExportError extends Error {
  constructor(
    public readonly code:
      | "pdf_export_size"
      | "pdf_export_integrity",
  ) {
    super(code);
    this.name = "TeslaPdfExportError";
  }
}

export function assertTeslaPdfExportBudget(
  bytes: number,
): void {
  if (
    !Number.isSafeInteger(bytes) ||
    bytes < 0 ||
    bytes > MAX_TESLA_PDF_EXPORT_BYTES
  ) {
    throw new TeslaPdfExportError(
      "pdf_export_size",
    );
  }
}

export function prepareTeslaPdfExport<T extends {
  id: number;
  pdfContent: Uint8Array;
  pdfSha256: string;
  pdfSizeBytes: number;
}>(row: T) {
  const {
    pdfContent,
    ...metadata
  } = row;

  if (
    !Number.isSafeInteger(row.id) ||
    row.id <= 0 ||
    !(pdfContent instanceof Uint8Array) ||
    pdfContent.byteLength === 0 ||
    pdfContent.byteLength !== row.pdfSizeBytes
  ) {
    throw new TeslaPdfExportError(
      "pdf_export_integrity",
    );
  }

  const actualHash = createHash("sha256")
    .update(pdfContent)
    .digest("hex");

  if (actualHash !== row.pdfSha256) {
    throw new TeslaPdfExportError(
      "pdf_export_integrity",
    );
  }

  const path =
    `documents/tesla-invoices/invoice-${row.id}.pdf`;

  return {
    metadata: {
      ...metadata,
      pdfPath: path,
    },
    content: pdfContent,
    file: {
      path,
      sha256: actualHash,
      bytes: pdfContent.byteLength,
    },
  };
}
