import {
  eq,
  inArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm";

import {
  chargeSessions,
  teslaChargingRecords,
  teslaPdfInvoices,
  type ImportDb,
} from "@drivechronik/db";

import {
  checkCsvAgainstPdf,
  normalizeInvoiceNumber,
} from "./teslaInvoiceCsvGuard";

import type {
  TeslaChargingCsvRow,
} from "./teslaChargingCsv";

type ExistingMatch = {
  status:
    | "matched"
    | "ambiguous"
    | "unmatched"
    | "vehicle_not_found";
  chargeSessionId: number | null;
  timeDiffMinutes: number | null;
};

export class TeslaCsvPdfConflictError
  extends Error {
  constructor(
    public readonly rowNumber: number,
  ) {
    super("Tesla CSV/PDF invoice conflict");
    this.name = "TeslaCsvPdfConflictError";
  }
}

export async function reconcileTeslaCsvPdf(
  db: ImportDb,
  rows: TeslaChargingCsvRow[],
  matches: ExistingMatch[],
  vehicleByVin: Map<string, number>,
): Promise<ExistingMatch[]> {
  if (rows.length === 0) return matches;

  const previousRows = await db
    .select({
      sourceHash:
        teslaChargingRecords.sourceHash,
      chargeSessionId:
        teslaChargingRecords.chargeSessionId,
      invoiceNumber:
        teslaChargingRecords.invoiceNumber,
    })
    .from(teslaChargingRecords)
    .where(
      inArray(
        teslaChargingRecords.sourceHash,
        rows.map((row) => row.sourceHash),
      ),
    );

  const previousByHash = new Map(
    previousRows.map((row) => [
      row.sourceHash,
      row,
    ]),
  );

  const numbers = [
    ...new Set(
      [
        ...rows.map(
          (row) => row.invoiceNumber,
        ),
        ...previousRows.map(
          (row) => row.invoiceNumber,
        ),
      ]
        .map(normalizeInvoiceNumber)
        .filter(
          (value): value is string =>
            value != null,
        ),
    ),
  ];

  const sessionIds = [
    ...new Set(
      [
        ...matches.map(
          (match) => match.chargeSessionId,
        ),
        ...previousRows.map(
          (row) => row.chargeSessionId,
        ),
      ].filter(
        (value): value is number =>
          value != null,
      ),
    ),
  ];

  const conditions: SQL[] = [];

  if (numbers.length > 0) {
    conditions.push(
      inArray(
        sql<string>`
          upper(trim(${teslaPdfInvoices.invoiceNumber}))
        `,
        numbers,
      ),
    );
  }

  if (sessionIds.length > 0) {
    conditions.push(
      inArray(
        teslaPdfInvoices.chargeSessionId,
        sessionIds,
      ),
    );
  }

  if (conditions.length === 0) {
    return matches;
  }

  const invoices = await db
    .select({
      chargeSessionId:
        teslaPdfInvoices.chargeSessionId,
      vehicleId:
        chargeSessions.vehicleId,
      invoiceNumber:
        teslaPdfInvoices.invoiceNumber,
      vin:
        teslaPdfInvoices.vin,
      eventDate:
        teslaPdfInvoices.eventDate,
      totalGross:
        teslaPdfInvoices.totalGross,
      currency:
        teslaPdfInvoices.currency,
    })
    .from(teslaPdfInvoices)
    .innerJoin(
      chargeSessions,
      eq(
        chargeSessions.id,
        teslaPdfInvoices.chargeSessionId,
      ),
    )
    .where(or(...conditions));

  return rows.map((row, index) => {
    const match = matches[index]!;
    const previous =
      previousByHash.get(row.sourceHash);

    const decision = checkCsvAgainstPdf(
      {
        invoiceNumber: row.invoiceNumber,
        vin: row.vin,
        vehicleId:
          vehicleByVin.get(
            row.vin.trim().toUpperCase(),
          ) ?? null,
        chargeStartTime: row.chargeStartTime,
        totalIncVat: row.totalIncVat,
        currency: row.currency,
        chargeSessionId: match.chargeSessionId,
        previousChargeSessionId:
          previous?.chargeSessionId ?? null,
        previousInvoiceNumber:
          previous?.invoiceNumber ?? null,
      },
      invoices,
    );

    if (decision.status === "conflict") {
      throw new TeslaCsvPdfConflictError(
        row.rowNumber,
      );
    }

    if (decision.status === "compatible") {
      return {
        status: "matched",
        chargeSessionId:
          decision.chargeSessionId,
        timeDiffMinutes:
          match.timeDiffMinutes,
      };
    }

    return match;
  });
}
