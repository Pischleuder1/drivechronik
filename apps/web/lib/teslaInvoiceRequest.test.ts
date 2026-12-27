import { describe, expect, it } from "vitest";

import {
  parseInvoiceChargeId,
  readTeslaInvoiceRequest,
} from "./teslaInvoiceRequest";

import {
  MAX_TESLA_INVOICE_PDF_BYTES,
} from "./teslaInvoicePdf";

function request(
  body: Uint8Array<ArrayBuffer>,
  headers: Record<string, string> = {},
) {
  return new Request(
    "http://localhost/api/import/tesla-invoice",
    {
      method: "POST",
      body,
      headers: {
        "Content-Type": "application/pdf",
        ...headers,
      },
    },
  );
}

describe("Tesla invoice uploads", () => {
  it("accepts a bounded PDF upload", async () => {
    const input =
      new TextEncoder().encode("%PDF-1.4");

    const result =
      await readTeslaInvoiceRequest(request(input));

    expect(result.toString()).toBe("%PDF-1.4");
  });

  it("rejects other content types", async () => {
    await expect(
      readTeslaInvoiceRequest(
        request(new Uint8Array(10), {
          "Content-Type": "text/plain",
        }),
      ),
    ).rejects.toMatchObject({
      status: 415,
    });
  });

  it("rejects oversized content-length headers", async () => {
    await expect(
      readTeslaInvoiceRequest(
        request(new Uint8Array(10), {
          "Content-Length": String(
            MAX_TESLA_INVOICE_PDF_BYTES + 1,
          ),
        }),
      ),
    ).rejects.toMatchObject({
      status: 413,
    });
  });

  it("enforces the actual byte limit without content length", async () => {
    await expect(
      readTeslaInvoiceRequest(
        request(new Uint8Array(
          MAX_TESLA_INVOICE_PDF_BYTES + 1,
        )),
      ),
    ).rejects.toMatchObject({
      status: 413,
    });
  });

  it("rejects empty uploads", async () => {
    await expect(
      readTeslaInvoiceRequest(
        request(new Uint8Array(0)),
      ),
    ).rejects.toThrow();
  });

  it("validates charging session IDs", () => {
    expect(parseInvoiceChargeId("42")).toBe(42);
    expect(parseInvoiceChargeId(null)).toBeUndefined();

    for (const invalid of [
      "0", "-1", "abc", "1.5", "9007199254740992",
    ]) {
      expect(
        () => parseInvoiceChargeId(invalid),
      ).toThrow();
    }
  });
});
