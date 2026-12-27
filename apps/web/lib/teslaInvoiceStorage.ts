import "server-only";

import { createHash } from "node:crypto";

import {
  and,
  eq,
  or,
  sql,
} from "drizzle-orm";

import {
  chargeSessions,
  completeImportRun,
  createImportRun,
  places,
  recordImportChange,
  teslaChargingRecords,
  teslaPdfInvoices,
  vehicles,
  type ImportDb,
} from "@drivechronik/db";

import { db } from "./db";

import {
  parseTeslaInvoicePdf,
} from "./teslaInvoicePdf";

import type {
  TeslaInvoicePdfData,
} from "./teslaInvoicePdfText";

import {
  findTeslaInvoiceMatch,
} from "./teslaInvoiceMatch";

import {
  decideTeslaInvoiceCost,
  hasTeslaCsvConflict,
} from "./teslaInvoiceCostPolicy";

export class TeslaInvoiceStorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TeslaInvoiceStorageError";
  }
}

const ISSUER = "Tesla Germany GmbH";

// Identischer Lock wie beim bestehenden Tesla-CSV-Import.
const TESLA_IMPORT_LOCK = 441726382;

export interface SaveTeslaInvoiceOptions {
  chargeSessionId: number;
  expectedSha256: string;
  confirmPartial?: boolean;
  confirmAmbiguous?: boolean;
  createdBy: string;
}

function sha256(bytes: Uint8Array): string {
  return createHash("sha256")
    .update(bytes)
    .digest("hex");
}

async function loadCandidates(
  database: ImportDb,
  invoice: TeslaInvoicePdfData,
) {
  return database
    .select({
      id: chargeSessions.id,
      vin: vehicles.vin,
      startTime: chargeSessions.startTime,
      endTime: chargeSessions.endTime,
      chargerType: chargeSessions.chargerType,
      chargerBrand: chargeSessions.chargerBrand,
      address: chargeSessions.address,
      placeName: places.name,
      energyUsedKwh: chargeSessions.energyUsedKwh,
      energyAddedKwh: chargeSessions.energyAddedKwh,
      cost: chargeSessions.cost,
      currency: chargeSessions.currency,
      costSource: chargeSessions.costSource,
    })
    .from(chargeSessions)
    .innerJoin(
      vehicles,
      eq(vehicles.id, chargeSessions.vehicleId),
    )
    .leftJoin(
      places,
      eq(places.id, chargeSessions.placeId),
    )
    .where(
      and(
        sql`upper(trim(${vehicles.vin})) =
            ${invoice.vin}`,

        sql`${chargeSessions.startTime} <
          (
            (${invoice.eventDate}::date + 1)::timestamp
            AT TIME ZONE 'Europe/Berlin'
          )`,

        sql`${chargeSessions.endTime} >
          (
            ${invoice.eventDate}::date::timestamp
            AT TIME ZONE 'Europe/Berlin'
          )`,
      ),
    );
}

async function loadExistingInvoices(
  database: ImportDb,
  invoice: TeslaInvoicePdfData,
  hash: string,
  chargeSessionId?: number,
) {
  return database
    .select({
      id: teslaPdfInvoices.id,
      chargeSessionId:
        teslaPdfInvoices.chargeSessionId,
      invoiceNumber:
        teslaPdfInvoices.invoiceNumber,
      issuer:
        teslaPdfInvoices.issuer,
      pdfSha256:
        teslaPdfInvoices.pdfSha256,
      costApplied:
        teslaPdfInvoices.costApplied,
    })
    .from(teslaPdfInvoices)
    .where(
      or(
        eq(teslaPdfInvoices.pdfSha256, hash),

        and(
          eq(teslaPdfInvoices.issuer, ISSUER),
          eq(
            teslaPdfInvoices.invoiceNumber,
            invoice.invoiceNumber.toUpperCase(),
          ),
        ),

        chargeSessionId === undefined
          ? undefined
          : eq(
            teslaPdfInvoices.chargeSessionId,
            chargeSessionId,
          ),
      ),
    );
}

export async function previewTeslaPdfInvoice(
  bytes: Uint8Array,
  selectedChargeSessionId?: number,
) {
  const invoice = await parseTeslaInvoicePdf(bytes);
  const hash = sha256(bytes);

  const candidates = await loadCandidates(
    db,
    invoice,
  );

  const match = findTeslaInvoiceMatch(
    invoice,
    candidates,
  );

  const existing = await loadExistingInvoices(
    db,
    invoice,
    hash,
    selectedChargeSessionId ??
      match.chargeSessionId ??
      undefined,
  );

  return {
    invoice,
    pdfSha256: hash,
    match,
    existing,
    candidates: candidates.map((candidate) => ({
      id: candidate.id,
      startTime: candidate.startTime,
      endTime: candidate.endTime,
      placeName: candidate.placeName,
      address: candidate.address,
      energyUsedKwh: candidate.energyUsedKwh,
      energyAddedKwh: candidate.energyAddedKwh,
      cost: candidate.cost,
      currency: candidate.currency,
      costSource: candidate.costSource,
      costWillBeApplied:
        decideTeslaInvoiceCost(candidate) === "apply",
    })),
  };
}

export async function saveTeslaPdfInvoice(
  input: Uint8Array,
  options: SaveTeslaInvoiceOptions,
) {
  if (
    !Number.isSafeInteger(options.chargeSessionId) ||
    options.chargeSessionId <= 0 ||
    !options.createdBy.trim()
  ) {
    throw new TeslaInvoiceStorageError(
      "Ungültige Importparameter.",
    );
  }

  const bytes = Buffer.from(input);

  const invoice = await parseTeslaInvoicePdf(bytes);

  const hash = sha256(bytes);

  if (hash !== options.expectedSha256) {
    throw new TeslaInvoiceStorageError(
      "Das PDF entspricht nicht der geprüften Vorschau.",
    );
  }

  return db.transaction(async (tx) => {

    await tx.execute(sql`
      SELECT pg_advisory_xact_lock(
        ${TESLA_IMPORT_LOCK}
      )
    `);

    // Ausgewählten Ladevorgang während des Imports sperren.
    const chargeRows = await tx
      .select({
        id: chargeSessions.id,
        vehicleId: chargeSessions.vehicleId,
        cost: chargeSessions.cost,
        currency: chargeSessions.currency,
        costSource: chargeSessions.costSource,
      })
      .from(chargeSessions)
      .where(
        eq(
          chargeSessions.id,
          options.chargeSessionId,
        ),
      )
      .for("update");

    const charge = chargeRows[0];

    if (!charge) {
      throw new TeslaInvoiceStorageError(
        "Ladevorgang nicht gefunden.",
      );
    }

    // Dublettenprüfung erneut innerhalb der Transaktion.
    const existing = await loadExistingInvoices(
      tx,
      invoice,
      hash,
      charge.id,
    );

    const identical = existing.find(
      (row) =>
        row.pdfSha256 === hash &&
        row.chargeSessionId === charge.id &&
        row.issuer === ISSUER &&
        row.invoiceNumber ===
          invoice.invoiceNumber.toUpperCase(),
    );

    if (identical) {
      return {
        status: "already_imported" as const,
        invoiceId: identical.id,
        chargeSessionId: charge.id,
        costApplied: identical.costApplied,
      };
    }

    if (existing.length > 0) {
      throw new TeslaInvoiceStorageError(
        "Für diese Rechnung oder Ladung liegt bereits ein anderes PDF vor.",
      );
    }

    // Keine Zuordnung allein anhand einer vom Client
    // gelieferten Ladevorgangs-ID.
    const candidates = await loadCandidates(
      tx,
      invoice,
    );

    const match = findTeslaInvoiceMatch(
      invoice,
      candidates,
    );

    const assessment = match.candidates.find(
      (row) => row.candidateId === charge.id,
    );

    const eligible =
      assessment?.reason === "full_energy" ||
      assessment?.reason === "partial_energy";

    if (!eligible) {
      throw new TeslaInvoiceStorageError(
        "Rechnung passt nicht sicher zum gewählten Ladevorgang.",
      );
    }

    if (
      match.status === "ambiguous" &&
      options.confirmAmbiguous !== true
    ) {
      throw new TeslaInvoiceStorageError(
        "Mehrdeutige Zuordnung muss ausdrücklich bestätigt werden.",
      );
    }

    if (
      match.status !== "ambiguous" &&
      match.chargeSessionId !== charge.id
    ) {
      throw new TeslaInvoiceStorageError(
        "Rechnungszuordnung hat sich geändert.",
      );
    }

    if (
      assessment.reason === "partial_energy" &&
      options.confirmPartial !== true
    ) {
      throw new TeslaInvoiceStorageError(
        "Teilweise abgerechnete Ladung muss bestätigt werden.",
      );
    }

    // Bestehende CSV-Rechnungen nicht erneut als
    // zusätzlichen Tesla-Abrechnungsdatensatz anlegen.
    const csvRows = await tx
      .select({
        vin: teslaChargingRecords.vin,
        invoiceNumber:
          teslaChargingRecords.invoiceNumber,
        chargeSessionId:
          teslaChargingRecords.chargeSessionId,
        totalIncVat:
          teslaChargingRecords.totalIncVat,
        currency:
          teslaChargingRecords.currency,
      })
      .from(teslaChargingRecords)
      .where(
        or(
          sql`upper(trim(
            ${teslaChargingRecords.invoiceNumber}
          )) = ${invoice.invoiceNumber.toUpperCase()}`,

          eq(
            teslaChargingRecords.chargeSessionId,
            charge.id,
          ),
        ),
      );

    if (
      hasTeslaCsvConflict(
        invoice,
        charge.id,
        csvRows,
      )
    ) {
      throw new TeslaInvoiceStorageError(
        "Konflikt mit vorhandenen Tesla-CSV-Rechnungsdaten.",
      );
    }

    const costApplied =
      decideTeslaInvoiceCost(charge) === "apply";

    const matchKind =
      match.status === "ambiguous"
        ? "manual"
        : assessment.reason === "partial_energy"
          ? "partial"
          : "full";

    const importRunId = await createImportRun(
      tx,
      {
        source: "tesla_pdf_invoice",
        vehicleId: charge.vehicleId,

        // Keine personenbezogenen Originaldateinamen
        // in der Import-Historie verwenden.
        fileName:
          `Tesla-${invoice.invoiceNumber}.pdf`,

        createdBy: options.createdBy,
      },
    );

    const inserted = await tx
      .insert(teslaPdfInvoices)
      .values({
        chargeSessionId: charge.id,
        importRunId,

        issuer: ISSUER,
        invoiceNumber:
          invoice.invoiceNumber.toUpperCase(),

        invoiceDate: invoice.invoiceDate,
        eventDate: invoice.eventDate,
        vin: invoice.vin,

        stationName: invoice.stationName,
        stationSerial: invoice.stationSerial,
        stallNumber: invoice.stallNumber,
        stationPowerKw: invoice.stationPowerKw,

        billedEnergyKwh:
          invoice.energyKwh.toFixed(6),

        unitPriceNet:
          invoice.unitPriceNet.toFixed(8),

        vatPercent:
          invoice.vatPercent.toFixed(2),

        totalNet: invoice.totalNet.toFixed(2),
        totalVat: invoice.totalVat.toFixed(2),
        totalGross: invoice.totalGross.toFixed(2),

        currency: invoice.currency,

        matchKind,
        costApplied,

        pdfSha256: hash,
        pdfSizeBytes: bytes.length,
        pdfContent: bytes,

        createdBy: options.createdBy,
      })
      .returning({
        id: teslaPdfInvoices.id,
      });

    const invoiceId = inserted[0]!.id;

    // Kein PDF-Inhalt in den Audit-/Rollback-Snapshots.
    await recordImportChange(tx, {
      importRunId,
      entityType: "tesla_pdf_invoice",
      entityId: invoiceId,
      action: "insert",
      after: {
        chargeSessionId: charge.id,
        importRunId,
        issuer: ISSUER,
        invoiceNumber:
          invoice.invoiceNumber.toUpperCase(),
        pdfSha256: hash,
        costApplied,
      },
    });

    if (costApplied) {
      const before = {
        cost: charge.cost,
        currency: charge.currency,
        costSource: charge.costSource,
      };

      const after = {
        cost: invoice.totalGross.toFixed(2),
        currency: invoice.currency,
        costSource: "tesla_invoice",
      };

      await tx
        .update(chargeSessions)
        .set({
          ...after,
          updatedAt: new Date(),
        })
        .where(
          eq(chargeSessions.id, charge.id),
        );

      await recordImportChange(tx, {
        importRunId,
        entityType: "charge_session",
        entityId: charge.id,
        action: "update",
        before,
        after,
        metadata: {
          source: "tesla_pdf_invoice",
          invoiceId,
        },
      });
    }

    await completeImportRun(
      tx,
      importRunId,
      {
        total: 1,
        inserted: 1,
        costApplied,
        matchKind,
      },
    );

    return {
      status: "imported" as const,
      invoiceId,
      chargeSessionId: charge.id,
      importRunId,
      costApplied,
    };

  });
}
