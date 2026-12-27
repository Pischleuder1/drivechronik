import {
  describe,
  expect,
  it,
} from "vitest";

import {
  createHash,
} from "node:crypto";

import {
  zipSync,
  unzipSync,
} from "fflate";

import {
  assertTeslaPdfExportBudget,
  MAX_TESLA_PDF_EXPORT_BYTES,
  prepareTeslaPdfExport,
} from "./teslaPdfExport";

// Synthetic test bytes, no personal invoice data.
const content = new TextEncoder().encode(
  "%PDF-1.4\nSynthetic export test\n%%EOF",
);

const sha256 = createHash("sha256")
  .update(content)
  .digest("hex");

const row = {
  id: 1,
  chargeSessionId: 100,
  invoiceNumber: "TEST-001",
  pdfContent: content,
  pdfSha256: sha256,
  pdfSizeBytes: content.byteLength,
};

describe("Tesla PDF export", () => {
  it("preserves the original PDF bytes", () => {
    const result =
      prepareTeslaPdfExport(row);

    expect(result.content).toEqual(content);
    expect(result.file.sha256).toBe(sha256);
  });

  it("excludes binary content from metadata", () => {
    const result =
      prepareTeslaPdfExport(row);

    expect(result.metadata)
      .not.toHaveProperty("pdfContent");

    expect(result.metadata.chargeSessionId)
      .toBe(100);
  });

  it("links metadata to the exported document", () => {
    const result =
      prepareTeslaPdfExport(row);

    expect(result.metadata.pdfPath)
      .toBe(result.file.path);

    expect(result.file.path).toBe(
      "documents/tesla-invoices/invoice-1.pdf",
    );
  });

  it("does not use invoice numbers as paths", () => {
    const result =
      prepareTeslaPdfExport({
        ...row,
        invoiceNumber: "../../example",
      });

    expect(result.file.path).toBe(
      "documents/tesla-invoices/invoice-1.pdf",
    );
  });

  it("rejects a wrong checksum", () => {
    expect(() =>
      prepareTeslaPdfExport({
        ...row,
        pdfSha256: "0".repeat(64),
      }),
    ).toThrow("pdf_export_integrity");
  });

  it("rejects an incorrect file size", () => {
    expect(() =>
      prepareTeslaPdfExport({
        ...row,
        pdfSizeBytes: 12345,
      }),
    ).toThrow("pdf_export_integrity");
  });

  it("rejects an invalid document ID", () => {
    expect(() =>
      prepareTeslaPdfExport({
        ...row,
        id: -1,
      }),
    ).toThrow("pdf_export_integrity");
  });

  it("preserves the checksum after ZIP round trip", () => {
    const document =
      prepareTeslaPdfExport(row);

    const zip = zipSync({
      [document.file.path]:
        document.content,
    });

    const restored =
      unzipSync(zip)[document.file.path];

    expect(restored).toEqual(content);

    expect(
      createHash("sha256")
        .update(restored!)
        .digest("hex"),
    ).toBe(sha256);
  });

  it("allows an empty PDF archive", () => {
    expect(() =>
      assertTeslaPdfExportBudget(0),
    ).not.toThrow();
  });

  it("allows the configured maximum", () => {
    expect(() =>
      assertTeslaPdfExportBudget(
        MAX_TESLA_PDF_EXPORT_BYTES,
      ),
    ).not.toThrow();
  });

  it("rejects an oversized archive", () => {
    expect(() =>
      assertTeslaPdfExportBudget(
        MAX_TESLA_PDF_EXPORT_BYTES + 1,
      ),
    ).toThrow("pdf_export_size");
  });

  it("rejects an invalid archive size", () => {
    expect(() =>
      assertTeslaPdfExportBudget(NaN),
    ).toThrow("pdf_export_size");
  });
});
