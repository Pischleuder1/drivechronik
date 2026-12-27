import { describe, expect, it } from "vitest";

import {
  readFile,
  readdir,
} from "node:fs/promises";

import { join } from "node:path";

import {
  extractTeslaInvoicePdfText,
  parseTeslaInvoicePdf,
  MAX_TESLA_INVOICE_PDF_BYTES,
} from "./teslaInvoicePdf";

function createPdf(lines: string[]): Buffer {
  const escapePdf = (value: string): string =>
    value
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)");

  const content = [
    "BT",
    "/F1 10 Tf",
    "14 TL",
    "40 790 Td",
    ...lines.map(
      (line, index) =>
        `${index ? "T* " : ""}(${escapePdf(line)}) Tj`,
    ),
    "ET",
  ].join("\n");

  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R " +
      "/MediaBox [0 0 850 850] " +
      "/Resources << /Font << /F1 4 0 R >> >> " +
      "/Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 " +
      "/BaseFont /Courier /Encoding /WinAnsiEncoding >>",
    `<< /Length ${Buffer.byteLength(content, "latin1")} >>\n` +
      `stream\n${content}\nendstream`,
  ];

  let pdf = "%PDF-1.4\n";

  const offsets = [0];

  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(pdf, "latin1"));

    pdf += `${i + 1} 0 obj\n`;
    pdf += `${objects[i]}\nendobj\n`;
  }

  const xref = Buffer.byteLength(pdf, "latin1");

  pdf += `xref\n0 ${offsets.length}\n`;
  pdf += "0000000000 65535 f \n";

  for (const offset of offsets.slice(1)) {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }

  pdf +=
    `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\n` +
    `startxref\n${xref}\n%%EOF\n`;

  return Buffer.from(pdf, "latin1");
}

// Synthetisches Testdokument, keine Originalrechnung.

const TEST_PDF = createPdf([
  "Tesla Germany GmbH",
  "Musterstraße 1       Rechnungsnummer       TEST-PDF-0001",
  "12345 Musterstadt    Rechnungsdatum        2026/12/01",
  "",
  "Verkauft an          Ladestation",
  "Max Mustermann       Musterstadt, Germany",
  "Teststraße 2         Musterweg 4",
  "12345 Testort        45678 Musterstadt DE",
  "",
  "Fahrzeugidentifikationsnummer: XP7YGCFR0VB000001",
  "",
  "2026/12/01     Stromgebühr     0.400000 / kWh     25.0000 kWh     19     10.00",
  "",
  "Teilsumme             10.00",
  "Gesamtsumme Steuern     1.90",
  "Gesamtbetrag (EUR)     11.90",
]);

describe("Tesla PDF extraction", () => {
  it("extracts text from a real PDF document", async () => {
    const text = await extractTeslaInvoicePdfText(TEST_PDF);

    expect(text).toContain("TEST-PDF-0001");
    expect(text).toContain("Stromgebühr");
  });

  it("parses an invoice directly from PDF bytes", async () => {
    const invoice = await parseTeslaInvoicePdf(TEST_PDF);

    expect(invoice.invoiceNumber).toBe("TEST-PDF-0001");
    expect(invoice.energyKwh).toBe(25);
    expect(invoice.totalGross).toBe(11.9);
    expect(invoice.eventDate).toBe("2026-12-01");
  });

  it("rejects non-PDF files", async () => {
    await expect(
      parseTeslaInvoicePdf(
        Buffer.from("Not a PDF"),
      ),
    ).rejects.toThrow();
  });

  it("rejects damaged PDF files", async () => {
    await expect(
      parseTeslaInvoicePdf(
        Buffer.from("%PDF-1.4\ninvalid"),
      ),
    ).rejects.toThrow();
  });

  it("rejects oversized files", async () => {
    const input = Buffer.alloc(
      MAX_TESLA_INVOICE_PDF_BYTES + 1,
    );

    await expect(
      parseTeslaInvoicePdf(input),
    ).rejects.toThrow();
  });

  it("rejects documents without invoice information", async () => {
    await expect(
      parseTeslaInvoicePdf(
        createPdf(["Unrelated document"]),
      ),
    ).rejects.toThrow();
  });
});

// Optionale lokale Prüfung privater Original-PDFs.
// Diese Dateien liegen bewusst außerhalb des Git-Repositories.

const privateDirectory =
  process.env.TESLA_INVOICE_TEST_DIR;

describe.skipIf(!privateDirectory)(
  "Local private invoice validation",
  () => {
    it("validates all supplied original invoices", async () => {
      const directory = privateDirectory!;

      const files = (await readdir(directory))
        .filter((name) => /\.pdf$/i.test(name));

      expect(files.length).toBeGreaterThan(0);

      for (const name of files) {
        const bytes = await readFile(
          join(directory, name),
        );

        const invoice = await parseTeslaInvoicePdf(bytes);

        expect(invoice.energyKwh).toBeGreaterThan(0);

        expect(
          Math.round(invoice.totalNet * 100) +
          Math.round(invoice.totalVat * 100),
        ).toBe(
          Math.round(invoice.totalGross * 100),
        );
      }

      console.info(
        `Private Originalrechnungen geprüft: ${files.length}`,
      );
    });
  },
);
