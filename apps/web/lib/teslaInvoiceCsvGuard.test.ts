import {
  describe,
  expect,
  it,
} from "vitest";

import {
  checkCsvAgainstPdf,
  type CsvInvoiceEvidence,
  type PdfInvoiceEvidence,
} from "./teslaInvoiceCsvGuard";

const pdf: PdfInvoiceEvidence = {
  chargeSessionId: 100,
  vehicleId: 1,
  invoiceNumber: "TEST-INV-001",
  vin: "TEST-VEHICLE-001",
  eventDate: "2026-01-01",
  totalGross: "1.50",
  currency: "EUR",
};

const csv: CsvInvoiceEvidence = {
  invoiceNumber: "TEST-INV-001",
  vin: "TEST-VEHICLE-001",
  vehicleId: 1,
  chargeStartTime: new Date(
    "2026-01-01T10:00:00Z",
  ),
  totalIncVat: 1.50,
  currency: "EUR",
  chargeSessionId: 100,
  previousChargeSessionId: null,
  previousInvoiceNumber: null,
};

describe("CSV/PDF invoice compatibility", () => {
  it("preserves CSV import without stored PDFs", () => {
    expect(
      checkCsvAgainstPdf(csv, []),
    ).toEqual({ status: "unaffected" });
  });

  it("accepts identical invoice metadata", () => {
    expect(
      checkCsvAgainstPdf(csv, [pdf]),
    ).toEqual({
      status: "compatible",
      chargeSessionId: 100,
    });
  });

  it("uses a confirmed PDF assignment for an unmatched CSV row", () => {
    expect(
      checkCsvAgainstPdf(
        {
          ...csv,
          chargeSessionId: null,
        },
        [pdf],
      ),
    ).toEqual({
      status: "compatible",
      chargeSessionId: 100,
    });
  });

  it("rejects a different amount", () => {
    expect(
      checkCsvAgainstPdf(
        { ...csv, totalIncVat: 15.00 },
        [pdf],
      ).status,
    ).toBe("conflict");
  });

  it("rejects a different currency", () => {
    expect(
      checkCsvAgainstPdf(
        { ...csv, currency: "CHF" },
        [pdf],
      ).status,
    ).toBe("conflict");
  });

  it("rejects a different vehicle", () => {
    expect(
      checkCsvAgainstPdf(
        { ...csv, vehicleId: 2 },
        [pdf],
      ).status,
    ).toBe("conflict");
  });

  it("rejects a different VIN", () => {
    expect(
      checkCsvAgainstPdf(
        { ...csv, vin: "OTHER" },
        [pdf],
      ).status,
    ).toBe("conflict");
  });

  it("rejects assignment to another session", () => {
    expect(
      checkCsvAgainstPdf(
        { ...csv, chargeSessionId: 200 },
        [pdf],
      ).status,
    ).toBe("conflict");
  });

  it("rejects another invoice for the same session", () => {
    expect(
      checkCsvAgainstPdf(
        {
          ...csv,
          invoiceNumber: "TEST-INV-002",
        },
        [pdf],
      ).status,
    ).toBe("conflict");
  });

  it("rejects a changed historical CSV assignment", () => {
    expect(
      checkCsvAgainstPdf(
        {
          ...csv,
          previousChargeSessionId: 200,
        },
        [pdf],
      ).status,
    ).toBe("conflict");
  });

  it("rejects a different local charging date", () => {
    expect(
      checkCsvAgainstPdf(
        {
          ...csv,
          chargeStartTime: new Date(
            "2026-01-02T10:00:00Z",
          ),
        },
        [pdf],
      ).status,
    ).toBe("conflict");
  });

  it("uses German local dates around midnight", () => {
    expect(
      checkCsvAgainstPdf(
        {
          ...csv,
          chargeStartTime: new Date(
            "2025-12-31T23:30:00Z",
          ),
        },
        [pdf],
      ).status,
    ).toBe("compatible");
  });

  it("normalises invoice number casing and whitespace", () => {
    expect(
      checkCsvAgainstPdf(
        {
          ...csv,
          invoiceNumber: " test-inv-001 ",
        },
        [pdf],
      ).status,
    ).toBe("compatible");
  });

  it("rejects incomplete billing information", () => {
    expect(
      checkCsvAgainstPdf(
        {
          ...csv,
          totalIncVat: null,
        },
        [pdf],
      ).status,
    ).toBe("conflict");
  });

  it("rejects conflicting PDF candidates", () => {
    expect(
      checkCsvAgainstPdf(
        csv,
        [
          pdf,
          {
            ...pdf,
            chargeSessionId: 200,
          },
        ],
      ).status,
    ).toBe("conflict");
  });
});
