export interface ExistingChargingCost {
  cost: string | null;
  currency: string | null;
  costSource: string | null;
}

export type InvoiceCostDecision =
  | "apply"
  | "preserve";

export function decideTeslaInvoiceCost(
  current: ExistingChargingCost,
): InvoiceCostDecision {
  // Manuelle Kosten haben immer Vorrang.
  if (current.costSource === "manual") {
    return "preserve";
  }

  // Automatische Schätzungen werden durch
  // tatsächliche Rechnungsbeträge ersetzt.
  if (current.costSource === "auto") {
    return "apply";
  }

  if (
    current.cost === null &&
    current.costSource === null
  ) {
    return "apply";
  }

  // Bereits aus anderen Quellen übernommene
  // oder unbekannte Kosten nicht überschreiben.
  return "preserve";
}

export interface ExistingTeslaCsvRecord {
  vin: string;
  invoiceNumber: string | null;
  chargeSessionId: number | null;
  totalIncVat: string | null;
  currency: string | null;
}

export interface InvoiceIdentity {
  vin: string;
  invoiceNumber: string;
  totalGross: number;
  currency: string;
}

export function hasTeslaCsvConflict(
  invoice: InvoiceIdentity,
  chargeSessionId: number,
  records: ExistingTeslaCsvRecord[],
): boolean {
  const vin = invoice.vin.trim().toUpperCase();

  const number =
    invoice.invoiceNumber.trim().toUpperCase();

  for (const record of records) {
    const recordNumber =
      record.invoiceNumber?.trim().toUpperCase() ?? "";

    const sameNumber = recordNumber === number;

    const sameSession =
      record.chargeSessionId === chargeSessionId;

    if (!sameNumber && !sameSession) {
      continue;
    }

    if (record.vin.trim().toUpperCase() !== vin) {
      return true;
    }

    if (
      sameNumber &&
      record.chargeSessionId !== null &&
      !sameSession
    ) {
      return true;
    }

    if (
      sameSession &&
      recordNumber &&
      !sameNumber
    ) {
      return true;
    }

    if (
      sameNumber &&
      record.currency &&
      record.currency.trim() !== invoice.currency
    ) {
      return true;
    }

    if (
      sameNumber &&
      record.totalIncVat !== null
    ) {
      const amount = Number(record.totalIncVat);

      if (
        !Number.isFinite(amount) ||
        Math.round(amount * 100) !==
          Math.round(invoice.totalGross * 100)
      ) {
        return true;
      }
    }
  }

  return false;
}
