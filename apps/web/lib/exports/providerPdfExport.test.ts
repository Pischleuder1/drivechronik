import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  assertProviderPdfExportBudget,
  prepareProviderPdfExport,
  ProviderPdfExportError,
} from "./providerPdfExport";

const content = new TextEncoder().encode("%PDF-test");
const sha256 = createHash("sha256")
  .update(content)
  .digest("hex");

const row = {
  id: 12,
  invoiceNumber: "masked-test",
  pdfContent: content,
  pdfSha256: sha256,
  pdfSizeBytes: content.byteLength,
};

describe("provider PDF export", () => {
  it("exports metadata and the original PDF with its checksum", () => {
    const result = prepareProviderPdfExport(row);

    expect(result.metadata).toMatchObject({
      id: 12,
      invoiceNumber: "masked-test",
      pdfPath:
        "documents/provider-invoices/invoice-12.pdf",
    });
    expect(result.metadata).not.toHaveProperty("pdfContent");
    expect(result.file).toEqual({
      path: "documents/provider-invoices/invoice-12.pdf",
      sha256,
      bytes: content.byteLength,
    });
    expect(result.content).toEqual(content);
  });

  it("rejects a PDF whose checksum does not match", () => {
    expect(() =>
      prepareProviderPdfExport({
        ...row,
        pdfSha256: "0".repeat(64),
      }),
    ).toThrowError(
      expect.objectContaining({
        code: "pdf_export_integrity",
      }),
    );
  });

  it("enforces the shared PDF export size limit", () => {
    expect(() =>
      assertProviderPdfExportBudget(
        128 * 1024 * 1024 + 1,
      ),
    ).toThrow(ProviderPdfExportError);

    expect(() =>
      assertProviderPdfExportBudget(0),
    ).not.toThrow();
  });
});
