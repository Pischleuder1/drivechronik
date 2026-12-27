import { describe, expect, it } from "vitest";

import {
  parseTeslaInvoicePdfText,
} from "./teslaInvoicePdfText";

// Synthetische Rechnung.
// Keine personenbezogenen Originaldaten.

const INVOICE = `
Tesla Germany GmbH
Musterstraße 1                 Rechnungsnummer                 TEST-0001
12345 Musterstadt              Rechnungsdatum                  2026/12/01

Verkauft an                    Ladestation
Max Mustermann                 Musterstadt, Germany
Teststraße 2                   Musterweg 4
12345 Testort                  45678 Musterstadt DE
test@example.invalid           S/N: TEST00001 - 2 / 250 kW DC

Fahrzeugidentifikationsnummer: XP7YGCFR0VB000001
Event-Datum Beschreibung Preis/Einheit Anzahl Steuern (%) Gesamt mtl. (EUR)
2026/12/01          Stromgebühr          0.400000 / kWh          25.0000 kWh          19          10.00

Teilsumme                      10.00
Gesamtsumme Steuern              1.90
Gesamtbetrag (EUR)              11.90
`;

describe("Tesla PDF invoice text", () => {
  it("extracts invoice details", () => {
    const result = parseTeslaInvoicePdfText(INVOICE);

    expect(result.invoiceNumber).toBe("TEST-0001");
    expect(result.invoiceDate).toBe("2026-12-01");
    expect(result.eventDate).toBe("2026-12-01");

    expect(result.vin).toBe("XP7YGCFR0VB000001");

    expect(result.stationName).toBe("Musterstadt, Germany");
    expect(result.stationSerial).toBe("TEST00001");
    expect(result.stallNumber).toBe(2);
    expect(result.stationPowerKw).toBe(250);
  });

  it("extracts energy, net, VAT and gross costs", () => {
    const result = parseTeslaInvoicePdfText(INVOICE);

    expect(result.energyKwh).toBe(25);
    expect(result.unitPriceNet).toBe(0.4);
    expect(result.unitPriceGross).toBeCloseTo(0.476);
    expect(result.totalNet).toBe(10);
    expect(result.totalVat).toBe(1.9);
    expect(result.totalGross).toBe(11.9);
    expect(result.vatPercent).toBe(19);
    expect(result.currency).toBe("EUR");
  });

  it("does not copy customer information", () => {
    const result = parseTeslaInvoicePdfText(INVOICE);

    const serialized = JSON.stringify(result);

    expect(serialized).not.toContain("Max Mustermann");
    expect(serialized).not.toContain("Teststraße");
    expect(serialized).not.toContain("example.invalid");
  });

  it("does not invent a charging timestamp", () => {
    expect(
      parseTeslaInvoicePdfText(INVOICE).eventDate,
    ).toBe("2026-12-01");
  });

  it("accepts decimal commas", () => {
    const modified = INVOICE
      .replace(/(\d)\.(\d)/g, "$1,$2");

    expect(
      parseTeslaInvoicePdfText(modified).totalGross,
    ).toBe(11.9);
  });

  it("rejects inconsistent invoice totals", () => {
    expect(() => parseTeslaInvoicePdfText(
      INVOICE.replace("11.90", "99.90"),
    )).toThrow();
  });

  it("rejects inconsistent energy costs", () => {
    expect(() => parseTeslaInvoicePdfText(
      INVOICE.replace("25.0000", "50.0000"),
    )).toThrow();
  });

  it("rejects invalid calendar dates", () => {
    expect(() => parseTeslaInvoicePdfText(
      INVOICE.replaceAll(
        "2026/12/01",
        "2026/02/30",
      ),
    )).toThrow();
  });

  it("rejects additional unsupported invoice positions", () => {
    const modified = INVOICE.replace(
      "Teilsumme",
      "2026/12/01 Blockiergebühr 1.00 / min 5 min 19 5.00\nTeilsumme",
    );

    expect(() => parseTeslaInvoicePdfText(
      modified,
    )).toThrow();
  });

  it("rejects unsupported currencies", () => {
    expect(() => parseTeslaInvoicePdfText(
      INVOICE.replace(
        "Gesamtbetrag (EUR)",
        "Gesamtbetrag (DKK)",
      ),
    )).toThrow();
  });

  it("rejects unrelated or empty documents", () => {
    expect(() => parseTeslaInvoicePdfText(
      "Unbekannte Rechnung",
    )).toThrow();

    expect(() => parseTeslaInvoicePdfText(
      "",
    )).toThrow();
  });
});
