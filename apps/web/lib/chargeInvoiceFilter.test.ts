import {
  describe,
  expect,
  it,
} from "vitest";

import {
  getChargeInvoiceState,
  matchesChargeInvoiceFilter,
  parseChargeInvoiceFilter,
} from "./chargeInvoiceFilter";

const completed = new Date(
  "2026-01-01T12:00:00Z",
);

const tesla = {
  chargerType: "dc" as const,
  chargerBrand: "Tesla",
  placeName: "Example Supercharger",
  address: "Example",
  endTime: completed,
};

const noInvoice = {
  pdfInvoiceId: null,
  hasCsvInvoice: false,
};

const pdfInvoice = {
  pdfInvoiceId: 1,
  hasCsvInvoice: false,
};

describe("charge invoice filters", () => {
  it("uses all as default", () => {
    expect(
      parseChargeInvoiceFilter(undefined),
    ).toBe("all");

    expect(
      parseChargeInvoiceFilter("invalid"),
    ).toBe("all");
  });

  it("recognises valid filters", () => {
    expect(
      parseChargeInvoiceFilter("with-pdf"),
    ).toBe("with-pdf");
  });

  it("shows all charging sessions", () => {
    expect(
      matchesChargeInvoiceFilter(
        getChargeInvoiceState(
          tesla,
          noInvoice,
        ),
        "all",
      ),
    ).toBe(true);
  });

  it("recognises Tesla Superchargers", () => {
    expect(
      matchesChargeInvoiceFilter(
        getChargeInvoiceState(
          tesla,
          noInvoice,
        ),
        "supercharger",
      ),
    ).toBe(true);
  });

  it("filters stored PDF invoices", () => {
    expect(
      matchesChargeInvoiceFilter(
        getChargeInvoiceState(
          tesla,
          pdfInvoice,
        ),
        "with-pdf",
      ),
    ).toBe(true);
  });

  it("filters missing PDF invoices", () => {
    expect(
      matchesChargeInvoiceFilter(
        getChargeInvoiceState(
          tesla,
          noInvoice,
        ),
        "without-pdf",
      ),
    ).toBe(true);
  });

  it("does not mark an active session as missing", () => {
    expect(
      matchesChargeInvoiceFilter(
        getChargeInvoiceState(
          {
            ...tesla,
            endTime: null,
          },
          noInvoice,
        ),
        "without-pdf",
      ),
    ).toBe(false);
  });

  it("excludes AC charging sessions", () => {
    expect(
      matchesChargeInvoiceFilter(
        getChargeInvoiceState(
          {
            ...tesla,
            chargerType: "ac",
          },
          noInvoice,
        ),
        "without-pdf",
      ),
    ).toBe(false);
  });

  it("excludes other DC charging operators", () => {
    expect(
      matchesChargeInvoiceFilter(
        getChargeInvoiceState(
          {
            ...tesla,
            chargerBrand: "IONITY",
          },
          noInvoice,
        ),
        "without-pdf",
      ),
    ).toBe(false);
  });

  it("distinguishes CSV records from PDF originals", () => {
    const state = getChargeInvoiceState(
      tesla,
      {
        ...noInvoice,
        hasCsvInvoice: true,
      },
    );

    expect(state.hasCsvInvoice).toBe(true);
    expect(state.hasPdf).toBe(false);

    expect(
      matchesChargeInvoiceFilter(
        state,
        "without-pdf",
      ),
    ).toBe(true);
  });

  it("keeps historical stored PDFs accessible", () => {
    const state = getChargeInvoiceState(
      {
        ...tesla,
        chargerBrand: null,
        placeName: null,
        address: null,
      },
      pdfInvoice,
    );

    expect(
      matchesChargeInvoiceFilter(
        state,
        "with-pdf",
      ),
    ).toBe(true);
  });
});
