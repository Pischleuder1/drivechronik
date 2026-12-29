import { createHash } from "node:crypto";

export const MAX_PROVIDER_PDF_EXPORT_BYTES =
  128 * 1024 * 1024;

export class ProviderPdfExportError extends Error {
  constructor(
    public readonly code:
      | "pdf_export_size"
      | "pdf_export_integrity",
  ) {
    super(code);
    this.name = "ProviderPdfExportError";
  }
}

export function assertProviderPdfExportBudget(
  bytes: number,
): void {
  if (
    !Number.isSafeInteger(bytes) ||
    bytes < 0 ||
    bytes > MAX_PROVIDER_PDF_EXPORT_BYTES
  ) {
    throw new ProviderPdfExportError(
      "pdf_export_size",
    );
  }
}

export function prepareProviderPdfExport<
  T extends {
    id: number;
    pdfContent: Uint8Array;
    pdfSha256: string;
    pdfSizeBytes: number;
  },
>(row: T) {
  const { pdfContent, ...metadata } = row;

  if (
    !Number.isSafeInteger(row.id) ||
    row.id <= 0 ||
    !(pdfContent instanceof Uint8Array) ||
    pdfContent.byteLength === 0 ||
    pdfContent.byteLength !== row.pdfSizeBytes
  ) {
    throw new ProviderPdfExportError(
      "pdf_export_integrity",
    );
  }

  const actualHash = createHash("sha256")
    .update(pdfContent)
    .digest("hex");

  if (actualHash !== row.pdfSha256) {
    throw new ProviderPdfExportError(
      "pdf_export_integrity",
    );
  }

  const filePath =
    `documents/provider-invoices/invoice-${row.id}.pdf`;

  return {
    metadata: {
      ...metadata,
      pdfPath: filePath,
    },
    content: pdfContent,
    file: {
      path: filePath,
      sha256: actualHash,
      bytes: pdfContent.byteLength,
    },
  };
}
