import { describe, expect, it } from "vitest";

import {
  decideTeslaInvoiceCost,
  hasTeslaCsvConflict,
  type ExistingTeslaCsvRecord,
} from "./teslaInvoiceCostPolicy";

const invoice = {
  vin: "XP7YGCFR0VB000001",
  invoiceNumber: "TEST-001",
  totalGross: 12.5,
  currency: "EUR",
};

const csv: ExistingTeslaCsvRecord = {
  vin: invoice.vin,
  invoiceNumber: invoice.invoiceNumber,
  chargeSessionId: 1,
  totalIncVat: "12.50",
  currency: "EUR",
};

describe("Invoice cost policy", () => {
  it("applies invoice costs when no costs are known", () => {
    expect(decideTeslaInvoiceCost({
      cost: null,
      currency: null,
      costSource: null,
    })).toBe("apply");
  });

  it("replaces automatic cost estimates", () => {
    expect(decideTeslaInvoiceCost({
      cost: "15.00",
      currency: "EUR",
      costSource: "auto",
    })).toBe("apply");
  });

  it("preserves manual costs", () => {
    expect(decideTeslaInvoiceCost({
      cost: "11.00",
      currency: "EUR",
      costSource: "manual",
    })).toBe("preserve");
  });

  it("preserves previously synchronized costs", () => {
    expect(decideTeslaInvoiceCost({
      cost: "11.00",
      currency: "EUR",
      costSource: "synced",
    })).toBe("preserve");
  });

  it("preserves unknown cost origins", () => {
    expect(decideTeslaInvoiceCost({
      cost: "11.00",
      currency: "EUR",
      costSource: null,
    })).toBe("preserve");
  });
});

describe("Cross-format invoice conflicts", () => {
  it("allows attaching a PDF to an identical CSV invoice", () => {
    expect(
      hasTeslaCsvConflict(invoice, 1, [csv]),
    ).toBe(false);
  });

  it("rejects a conflicting charging session", () => {
    expect(
      hasTeslaCsvConflict(invoice, 2, [csv]),
    ).toBe(true);
  });

  it("rejects a conflicting vehicle", () => {
    expect(
      hasTeslaCsvConflict(invoice, 1, [{
        ...csv,
        vin: "XP7YGCFR0VB000002",
      }]),
    ).toBe(true);
  });

  it("rejects different invoice numbers for the same charge", () => {
    expect(
      hasTeslaCsvConflict(invoice, 1, [{
        ...csv,
        invoiceNumber: "OTHER-002",
      }]),
    ).toBe(true);
  });

  it("rejects conflicting amounts", () => {
    expect(
      hasTeslaCsvConflict(invoice, 1, [{
        ...csv,
        totalIncVat: "100.00",
      }]),
    ).toBe(true);
  });

  it("rejects conflicting currencies", () => {
    expect(
      hasTeslaCsvConflict(invoice, 1, [{
        ...csv,
        currency: "DKK",
      }]),
    ).toBe(true);
  });

  it("recognizes an invoice not yet linked through CSV", () => {
    expect(
      hasTeslaCsvConflict(invoice, 1, [{
        ...csv,
        chargeSessionId: null,
      }]),
    ).toBe(false);
  });
});
