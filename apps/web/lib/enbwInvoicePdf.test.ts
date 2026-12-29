import { describe, expect, it } from "vitest";

import {
  extractEnbwInvoicePdfText,
  MAX_ENBW_INVOICE_PDF_BYTES,
} from "./enbwInvoicePdf";

describe("EnBW PDF runtime validation", () => {
  it("rejects a non-PDF payload", async () => {
    await expect(
      extractEnbwInvoicePdfText(
        Buffer.from("not a PDF"),
      ),
    ).rejects.toThrow("kein PDF-Dokument");
  });

  it("rejects files larger than 5 MB", async () => {
    const bytes = Buffer.alloc(
      MAX_ENBW_INVOICE_PDF_BYTES + 1,
    );
    bytes.write("%PDF-");

    await expect(
      extractEnbwInvoicePdfText(bytes),
    ).rejects.toThrow("maximal 5 MB");
  });

  it("rejects undersized files", async () => {
    await expect(
      extractEnbwInvoicePdfText(
        Buffer.from("%PDF"),
      ),
    ).rejects.toThrow("Ungültige Dateigröße");
  });
});
