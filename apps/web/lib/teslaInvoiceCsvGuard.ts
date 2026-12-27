export interface PdfInvoiceEvidence {
  chargeSessionId: number;
  vehicleId: number;
  invoiceNumber: string;
  vin: string;
  eventDate: string;
  totalGross: string;
  currency: string;
}

export interface CsvInvoiceEvidence {
  invoiceNumber: string | null;
  vin: string;
  vehicleId: number | null;
  chargeStartTime: Date;
  totalIncVat: number | null;
  currency: string | null;
  chargeSessionId: number | null;
  previousChargeSessionId: number | null;
  previousInvoiceNumber: string | null;
}

export type CsvInvoiceDecision =
  | { status: "unaffected" }
  | {
      status: "compatible";
      chargeSessionId: number;
    }
  | { status: "conflict" };

export function normalizeInvoiceNumber(
  value: string | null,
): string | null {
  return value?.trim().toUpperCase() || null;
}

function berlinDate(date: Date): string {
  const parts = new Intl.DateTimeFormat(
    "en-GB",
    {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      timeZone: "Europe/Berlin",
    },
  ).formatToParts(date);

  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value;

  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function checkCsvAgainstPdf(
  csv: CsvInvoiceEvidence,
  invoices: readonly PdfInvoiceEvidence[],
): CsvInvoiceDecision {
  const number =
    normalizeInvoiceNumber(csv.invoiceNumber);

  const previousNumber =
    normalizeInvoiceNumber(csv.previousInvoiceNumber);

  const relevant = invoices.filter((pdf) => {
    const pdfNumber =
      normalizeInvoiceNumber(pdf.invoiceNumber);

    return (
      (number != null && pdfNumber === number) ||
      (
        previousNumber != null &&
        pdfNumber === previousNumber
      ) ||
      pdf.chargeSessionId === csv.chargeSessionId ||
      pdf.chargeSessionId === csv.previousChargeSessionId
    );
  });

  if (relevant.length === 0) {
    return { status: "unaffected" };
  }

  if (relevant.length !== 1) {
    return { status: "conflict" };
  }

  const pdf = relevant[0]!;

  const pdfNumber =
    normalizeInvoiceNumber(pdf.invoiceNumber);

  if (
    number == null ||
    number !== pdfNumber ||
    (
      previousNumber != null &&
      previousNumber !== pdfNumber
    ) ||
    csv.vehicleId !== pdf.vehicleId ||
    csv.vin.trim().toUpperCase() !==
      pdf.vin.trim().toUpperCase() ||
    !Number.isFinite(
      csv.chargeStartTime.getTime(),
    ) ||
    berlinDate(csv.chargeStartTime) !== pdf.eventDate ||
    csv.currency?.trim().toUpperCase() !==
      pdf.currency.trim().toUpperCase() ||
    csv.totalIncVat == null ||
    !Number.isFinite(csv.totalIncVat) ||
    !Number.isFinite(Number(pdf.totalGross)) ||
    Math.round(csv.totalIncVat * 100) !==
      Math.round(Number(pdf.totalGross) * 100) ||
    (
      csv.chargeSessionId != null &&
      csv.chargeSessionId !== pdf.chargeSessionId
    ) ||
    (
      csv.previousChargeSessionId != null &&
      csv.previousChargeSessionId !== pdf.chargeSessionId
    )
  ) {
    return { status: "conflict" };
  }

  return {
    status: "compatible",
    chargeSessionId: pdf.chargeSessionId,
  };
}
