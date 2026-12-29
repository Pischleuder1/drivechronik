import { describe, expect, it } from "vitest";

import {
  parseEnbwInvoicePdfText,
} from "./enbwInvoicePdfText";

const INVOICE = `
EnBW Energie Baden-Württemberg AG
Ihre EnBW mobility+ Rechnung                         4. Dezember 2026
für Deutschland im Dezember 2026
Rechnungs-Nr.
180 214 170 989
Summe 1       17,26 €         3,28 €       20,54 €
Rechnungsendbetrag                         20,54 €

Ihre Einzelladevorgänge im Detail

  1 04.12.2026 Strubbergstraße 4         DC      Energie          44,67 kWh          17,26 €      20,54 €
                 32312 Lübbecke                    Gesamt                                  17,26 €      20,54 €

Ladestart:       04.12.2026 15:48:05    Ladepunkt-ID:          DE*EBW*E909578*2
Ladeende:        04.12.2026 16:31:47    Transaktions-ID:       DEEBWCWHSFGPTJBQY8DYDHWMP60VTR
Ladedauer:       00:43:42               Ladevorgang über:      Ladekarte (LMNR-0BMG-X4DD-0200)
                                        Details:               Ladekosten für 44,669 kWh zu 46 ct/kWh = 2054 ct
`;

const ZERO_INVOICE = `
EnBW Energie Baden-Württemberg AG
Ihre EnBW mobility+ Rechnung 30. November 2026
für Deutschland im November 2026
Rechnungs-Nr.
180 211 135 377
Summe 1 0,00 € 0,00 € 0,00 €
Rechnungsendbetrag 0,00 €
Ihre bestellten Ladekarten
`;

describe("EnBW invoice text parser", () => {
  it("extracts a charging position and exact billed energy", () => {
    const result = parseEnbwInvoicePdfText(INVOICE);

    expect(result.invoiceNumber).toBe("180214170989");
    expect(result.invoiceDate).toBe("2026-12-04");
    expect(result.billingMonth).toBe("2026-12");
    expect(result.totalGross).toBe(20.54);
    expect(result.charges).toHaveLength(1);
    expect(result.charges[0]?.energyKwh).toBe(44.669);
    expect(result.charges[0]?.city).toBe("Lübbecke");
    expect(result.charges[0]?.evseId).toBe("DE*EBW*E909578*2");
    expect(result.charges[0]?.transactionId)
      .toBe("DEEBWCWHSFGPTJBQY8DYDHWMP60VTR");
    expect(result.charges[0]?.durationSeconds).toBe(2622);
  });

  it("accepts a zero invoice with no charging sessions", () => {
    const result = parseEnbwInvoicePdfText(ZERO_INVOICE);

    expect(result.totalGross).toBe(0);
    expect(result.charges).toEqual([]);
  });

  it("rejects unrelated documents", () => {
    expect(() => parseEnbwInvoicePdfText("unrelated"))
      .toThrow();
  });

  it("rejects an inconsistent invoice total", () => {
    expect(() => parseEnbwInvoicePdfText(
      INVOICE.replace("20,54 €", "99,99 €"),
    )).toThrow();
  });

  it("rejects missing EVSE or transaction detail", () => {
    expect(() => parseEnbwInvoicePdfText(
      INVOICE.replace("DEEBWCWHSFGPTJBQY8DYDHWMP60VTR", ""),
    )).toThrow();
  });
});
