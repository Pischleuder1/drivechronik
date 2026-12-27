import {
  and,
  eq,
  gte,
  lt,
  sql,
} from "drizzle-orm";

import {
  chargeSessions,
  teslaChargingRecords,
  teslaPdfInvoices,
} from "@drivechronik/db";

import { db } from "./db";

export async function getChargeInvoiceOverview(
  vehicleId: number,
  start: Date,
  end: Date,
) {
  const rows = await db
    .select({
      id: chargeSessions.id,

      chargerBrand:
        chargeSessions.chargerBrand,

      pdfInvoiceId:
        teslaPdfInvoices.id,

      hasCsvInvoice: sql<boolean>`
        exists (
          select 1
          from ${teslaChargingRecords}
          where
            ${teslaChargingRecords.chargeSessionId}
              = ${chargeSessions.id}
          and (
            nullif(
              trim(${teslaChargingRecords.invoiceNumber}),
              ''
            ) is not null

            or

            nullif(
              trim(${teslaChargingRecords.invoiceUrl}),
              ''
            ) is not null
          )
        )
      `,
    })
    .from(chargeSessions)
    .leftJoin(
      teslaPdfInvoices,
      eq(
        teslaPdfInvoices.chargeSessionId,
        chargeSessions.id,
      ),
    )
    .where(
      and(
        eq(chargeSessions.vehicleId, vehicleId),
        gte(chargeSessions.startTime, start),
        lt(chargeSessions.startTime, end),
      ),
    );

  return new Map(
    rows.map((row) => [row.id, row]),
  );
}
