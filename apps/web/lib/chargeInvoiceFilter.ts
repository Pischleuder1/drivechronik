import {
  isTeslaSupercharger,
} from "./teslaInvoiceMatch";

export const CHARGE_INVOICE_FILTERS = [
  "all",
  "supercharger",
  "with-pdf",
  "without-pdf",
] as const;

export type ChargeInvoiceFilter =
  typeof CHARGE_INVOICE_FILTERS[number];

export interface ChargeInvoiceState {
  supercharger: boolean;
  completed: boolean;
  hasPdf: boolean;
  hasCsvInvoice: boolean;
}

export function parseChargeInvoiceFilter(
  value: unknown,
): ChargeInvoiceFilter {
  return CHARGE_INVOICE_FILTERS.includes(
    value as ChargeInvoiceFilter,
  )
    ? value as ChargeInvoiceFilter
    : "all";
}

export function getChargeInvoiceState(
  charge: Parameters<typeof isTeslaSupercharger>[0] & {
    endTime: Date | null;
  },
  invoice: {
    pdfInvoiceId: number | null;
    hasCsvInvoice: boolean;
  },
): ChargeInvoiceState {
  const hasPdf = invoice.pdfInvoiceId != null;

  return {
    supercharger:
      hasPdf || isTeslaSupercharger(charge),
    completed: charge.endTime != null,
    hasPdf,
    hasCsvInvoice: invoice.hasCsvInvoice,
  };
}

export function matchesChargeInvoiceFilter(
  state: ChargeInvoiceState,
  filter: ChargeInvoiceFilter,
): boolean {
  switch (filter) {
    case "all":
      return true;

    case "supercharger":
      return state.supercharger;

    case "with-pdf":
      return state.supercharger &&
        state.hasPdf;

    case "without-pdf":
      return state.supercharger &&
        state.completed &&
        !state.hasPdf;
  }
}
