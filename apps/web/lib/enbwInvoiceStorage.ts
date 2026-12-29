import "server-only";

import { createHash } from "node:crypto";

import {
  and,
  eq,
  gte,
  lte,
  or,
  sql,
} from "drizzle-orm";

import {
  chargeSessions,
  completeImportRun,
  createImportRun,
  places,
  providerPdfInvoiceItems,
  providerPdfInvoices,
  recordImportChange,
  teslaPdfInvoices,
  type ImportDb,
} from "@drivechronik/db";

import { db } from "./db";
import {
  MAX_ENBW_INVOICE_PDF_BYTES,
  parseEnbwInvoicePdf,
} from "./enbwInvoicePdf";
import {
  matchEnbwInvoiceCharge,
  type EnbwChargeCandidate,
} from "./enbwInvoiceMatch";
import type {
  EnbwInvoiceCharge,
  EnbwInvoicePdfData,
} from "./enbwInvoicePdfText";
import {
  decideTeslaInvoiceCost,
} from "./teslaInvoiceCostPolicy";

const ISSUER = "EnBW mobility+";
const INVOICE_IMPORT_LOCK = 441726382;
const MATCH_WINDOW_MS = 5 * 60 * 1000;

export class EnbwInvoiceStorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EnbwInvoiceStorageError";
  }
}

export interface PreviewEnbwInvoiceItem {
  item: EnbwInvoiceCharge;
  match: ReturnType<typeof matchEnbwInvoiceCharge>;
  candidates: Array<{
    id: number;
    startTime: Date;
    endTime: Date | null;
    chargerType: string | null;
    address: string | null;
    placeName: string | null;
    energyUsedKwh: number | null;
    cost: string | null;
    currency: string | null;
    costSource: string | null;
  }>;
}

function sha256(bytes: Uint8Array): string {
  return createHash("sha256")
    .update(bytes)
    .digest("hex");
}

async function loadCandidates(
  database: ImportDb,
  item: EnbwInvoiceCharge,
) {
  const eventStart = new Date(item.startTime);
  const from = new Date(
    eventStart.getTime() - MATCH_WINDOW_MS,
  );
  const to = new Date(
    eventStart.getTime() + MATCH_WINDOW_MS,
  );

  return database
    .select({
      id: chargeSessions.id,
      startTime: chargeSessions.startTime,
      endTime: chargeSessions.endTime,
      chargerType: chargeSessions.chargerType,
      address: chargeSessions.address,
      placeName: places.name,
      energyUsedKwh: chargeSessions.energyUsedKwh,
      cost: chargeSessions.cost,
      currency: chargeSessions.currency,
      costSource: chargeSessions.costSource,
    })
    .from(chargeSessions)
    .leftJoin(
      places,
      eq(places.id, chargeSessions.placeId),
    )
    .where(
      and(
        gte(chargeSessions.startTime, from),
        lte(chargeSessions.startTime, to),
      ),
    );
}

async function findExistingInvoice(
  database: ImportDb,
  invoice: EnbwInvoicePdfData,
  hash: string,
) {
  return database
    .select({
      id: providerPdfInvoices.id,
      issuer: providerPdfInvoices.issuer,
      invoiceNumber: providerPdfInvoices.invoiceNumber,
      pdfSha256: providerPdfInvoices.pdfSha256,
      importRunId: providerPdfInvoices.importRunId,
    })
    .from(providerPdfInvoices)
    .where(
      or(
        eq(providerPdfInvoices.pdfSha256, hash),
        and(
          eq(providerPdfInvoices.issuer, ISSUER),
          eq(
            providerPdfInvoices.invoiceNumber,
            invoice.invoiceNumber,
          ),
        ),
      ),
    );
}

export async function previewEnbwPdfInvoice(
  input: Uint8Array,
) {
  const bytes = Buffer.from(input);
  const invoice = await parseEnbwInvoicePdf(bytes);
  const hash = sha256(bytes);

  const items: PreviewEnbwInvoiceItem[] = [];

  for (const item of invoice.charges) {
    const candidates = await loadCandidates(db, item);
    const match = matchEnbwInvoiceCharge(
      item,
      candidates,
    );

    items.push({
      item,
      match,
      candidates: candidates.map((candidate) => ({
        id: candidate.id,
        startTime: candidate.startTime,
        endTime: candidate.endTime,
        chargerType: candidate.chargerType,
        address: candidate.address,
        placeName: candidate.placeName,
        energyUsedKwh: candidate.energyUsedKwh,
        cost: candidate.cost,
        currency: candidate.currency,
        costSource: candidate.costSource,
      })),
    });
  }

  return {
    invoice,
    pdfSha256: hash,
    existing: await findExistingInvoice(
      db,
      invoice,
      hash,
    ),
    items,
  };
}

export interface SaveEnbwInvoiceOptions {
  expectedSha256: string;
  createdBy: string;
  confirmPartialLineNumbers?: number[];
  manualMatches?: Record<number, number>;
}

function snapshotInvoiceHeader(
  invoice: EnbwInvoicePdfData,
  hash: string,
  byteLength: number,
  importRunId: number,
  createdBy: string,
) {
  return {
    importRunId,
    issuer: ISSUER,
    invoiceNumber: invoice.invoiceNumber,
    invoiceDate: invoice.invoiceDate,
    billingMonth: invoice.billingMonth,
    totalNet: invoice.totalNet.toFixed(2),
    totalVat: invoice.totalVat.toFixed(2),
    totalGross: invoice.totalGross.toFixed(2),
    currency: invoice.currency,
    pdfSha256: hash,
    pdfSizeBytes: byteLength,
    createdBy,
  };
}

function itemSnapshot(values: {
  invoiceId: number;
  chargeSessionId: number | null;
  lineNumber: number;
  eventDate: string;
  startTime: Date;
  endTime: Date;
  durationSeconds: number;
  stationAddress: string;
  postalCode: string;
  city: string;
  chargerType: "ac" | "dc";
  evseId: string;
  transactionId: string;
  paymentMethod: string;
  energyKwh: string;
  totalNet: string;
  totalGross: string;
  matchKind: "unmatched" | "full" | "partial" | "manual";
  costApplied: boolean;
}) {
  return values;
}

export async function saveEnbwPdfInvoice(
  input: Uint8Array,
  options: SaveEnbwInvoiceOptions,
) {
  if (
    !options.createdBy.trim() ||
    !/^[a-f0-9]{64}$/.test(options.expectedSha256)
  ) {
    throw new EnbwInvoiceStorageError(
      "Ungültige Importparameter.",
    );
  }

  const bytes = Buffer.from(input);

  if (
    bytes.byteLength < 5 ||
    bytes.byteLength > MAX_ENBW_INVOICE_PDF_BYTES
  ) {
    throw new EnbwInvoiceStorageError(
      "PDF-Datei ist ungültig oder größer als 5 MB.",
    );
  }

  const invoice = await parseEnbwInvoicePdf(bytes);
  const hash = sha256(bytes);

  if (hash !== options.expectedSha256) {
    throw new EnbwInvoiceStorageError(
      "Das PDF entspricht nicht der geprüften Vorschau.",
    );
  }

  return db.transaction(async (tx) => {
    await tx.execute(sql`
      select pg_advisory_xact_lock(
        ${INVOICE_IMPORT_LOCK}
      )
    `);

    const existing = await findExistingInvoice(
      tx,
      invoice,
      hash,
    );

    const identical = existing.find(
      (row) =>
        row.pdfSha256 === hash &&
        row.issuer === ISSUER &&
        row.invoiceNumber === invoice.invoiceNumber,
    );

    if (identical) {
      return {
        status: "already_imported" as const,
        invoiceId: identical.id,
        importRunId: identical.importRunId,
        itemCount: invoice.charges.length,
        costApplied: 0,
      };
    }

    if (existing.length > 0) {
      throw new EnbwInvoiceStorageError(
        "Für diese Rechnungsnummer oder PDF-Datei existiert bereits ein anderer Import.",
      );
    }

    const plans: Array<{
      item: EnbwInvoiceCharge;
      candidates: EnbwChargeCandidate[];
      match: ReturnType<typeof matchEnbwInvoiceCharge>;
      manual: boolean;
    }> = [];

    for (const item of invoice.charges) {
      const candidates = await loadCandidates(tx, item);
      plans.push({
        item,
        candidates,
        match: matchEnbwInvoiceCharge(item, candidates),
        manual: false,
      });
    }

    for (const [lineText, sessionId] of Object.entries(
      options.manualMatches ?? {},
    )) {
      const lineNumber = Number(lineText);

      if (
        !Number.isSafeInteger(lineNumber) ||
        lineNumber <= 0 ||
        !Number.isSafeInteger(sessionId) ||
        sessionId <= 0
      ) {
        throw new EnbwInvoiceStorageError(
          "Ungültige manuelle Zuordnung.",
        );
      }

      const plan = plans.find(
        (entry) => entry.item.lineNumber === lineNumber,
      );

      if (!plan) {
        throw new EnbwInvoiceStorageError(
          "Die manuell gewählte Rechnungsposition existiert nicht.",
        );
      }

      const candidate = plan.candidates.find(
        (entry) => entry.id === sessionId,
      );

      if (!candidate) {
        throw new EnbwInvoiceStorageError(
          "Der manuell gewählte Ladevorgang ist kein Vorschlag dieser Vorschau mehr.",
        );
      }

      plan.match = {
        status: "matched",
        chargeSessionId: sessionId,
        candidates: plan.match.candidates,
      };
      plan.manual = true;
    }

    const matchedSessionIds = plans
      .map((plan) => plan.match.chargeSessionId)
      .filter((id): id is number => id !== null);

    if (new Set(matchedSessionIds).size !== matchedSessionIds.length) {
      throw new EnbwInvoiceStorageError(
        "Mehrere Rechnungspositionen passen auf denselben Ladevorgang. Bitte manuell prüfen.",
      );
    }

    const importRunId = await createImportRun(tx, {
      source: "enbw_pdf_invoice",
      fileName: "EnBW-Rechnung.pdf",
      createdBy: options.createdBy,
    });

    const insertedHeader = await tx
      .insert(providerPdfInvoices)
      .values({
        importRunId,
        issuer: ISSUER,
        invoiceNumber: invoice.invoiceNumber,
        invoiceDate: invoice.invoiceDate,
        billingMonth: invoice.billingMonth,
        totalNet: invoice.totalNet.toFixed(2),
        totalVat: invoice.totalVat.toFixed(2),
        totalGross: invoice.totalGross.toFixed(2),
        currency: invoice.currency,
        pdfSha256: hash,
        pdfSizeBytes: bytes.byteLength,
        pdfContent: bytes,
        createdBy: options.createdBy,
      })
      .returning({
        id: providerPdfInvoices.id,
      });

    const invoiceId = insertedHeader[0]!.id;

    await recordImportChange(tx, {
      importRunId,
      entityType: "provider_pdf_invoice",
      entityId: invoiceId,
      action: "insert",
      after: snapshotInvoiceHeader(
        invoice,
        hash,
        bytes.byteLength,
        importRunId,
        options.createdBy,
      ),
    });

    let costAppliedCount = 0;
    let matchedCount = 0;

    for (const plan of plans) {
      const { item, match } = plan;
      const chargeSessionId = match.chargeSessionId;

      let matchKind:
        | "unmatched"
        | "full"
        | "partial"
        | "manual" = "unmatched";
      let costApplied = false;
      let charge: {
        id: number;
        vehicleId: number;
        cost: string | null;
        currency: string | null;
        costSource: string | null;
      } | null = null;

      if (chargeSessionId !== null) {
        const rows = await tx
          .select({
            id: chargeSessions.id,
            vehicleId: chargeSessions.vehicleId,
            cost: chargeSessions.cost,
            currency: chargeSessions.currency,
            costSource: chargeSessions.costSource,
          })
          .from(chargeSessions)
          .where(eq(chargeSessions.id, chargeSessionId))
          .for("update");

        charge = rows[0] ?? null;

        if (!charge) {
          throw new EnbwInvoiceStorageError(
            "Ein zugeordneter Ladevorgang wurde nicht gefunden.",
          );
        }

        const teslaInvoiceRows = await tx
          .select({ id: teslaPdfInvoices.id })
          .from(teslaPdfInvoices)
          .where(
            eq(
              teslaPdfInvoices.chargeSessionId,
              chargeSessionId,
            ),
          )
          .limit(1);

        const providerInvoiceRows = await tx
          .select({ id: providerPdfInvoiceItems.id })
          .from(providerPdfInvoiceItems)
          .where(
            eq(
              providerPdfInvoiceItems.chargeSessionId,
              chargeSessionId,
            ),
          )
          .limit(1);

        if (
          teslaInvoiceRows.length > 0 ||
          providerInvoiceRows.length > 0
        ) {
          throw new EnbwInvoiceStorageError(
            "Der Ladevorgang ist bereits mit einer Rechnung verknüpft.",
          );
        }

        const assessment = match.candidates.find(
          (candidate) =>
            candidate.candidateId === chargeSessionId,
        );

        const difference = assessment?.energyDifferenceKwh;
        const tolerance = Math.max(
          0.5,
          item.energyKwh * 0.05,
        );

        const energyConsistent =
          difference !== null &&
          difference !== undefined &&
          Math.abs(difference) <= tolerance;

        matchKind = plan.manual
          ? "manual"
          : energyConsistent
            ? "full"
            : "partial";

        const partialWasConfirmed =
          options.confirmPartialLineNumbers?.includes(
            item.lineNumber,
          ) ?? false;

        costApplied =
          (energyConsistent || partialWasConfirmed) &&
          decideTeslaInvoiceCost(charge) === "apply";

        matchedCount++;
      }

      const values = {
        invoiceId,
        chargeSessionId,
        lineNumber: item.lineNumber,
        eventDate: item.eventDate,
        startTime: new Date(item.startTime),
        endTime: new Date(item.endTime),
        durationSeconds: item.durationSeconds,
        stationAddress: item.stationAddress,
        postalCode: item.postalCode,
        city: item.city,
        chargerType: item.chargerType,
        evseId: item.evseId,
        transactionId: item.transactionId,
        paymentMethod: item.paymentMethod,
        energyKwh: item.energyKwh.toFixed(6),
        totalNet: item.netAmount.toFixed(2),
        totalGross: item.grossAmount.toFixed(2),
        matchKind,
        costApplied,
      };

      const insertedItem = await tx
        .insert(providerPdfInvoiceItems)
        .values(values)
        .returning({
          id: providerPdfInvoiceItems.id,
        });

      await recordImportChange(tx, {
        importRunId,
        entityType: "provider_pdf_invoice_item",
        entityId: insertedItem[0]!.id,
        action: "insert",
        after: itemSnapshot(values),
      });

      if (charge && costApplied) {
        const before = {
          cost: charge.cost,
          currency: charge.currency,
          costSource: charge.costSource,
        };

        const after = {
          cost: item.grossAmount.toFixed(2),
          currency: invoice.currency,
          costSource: "enbw_invoice",
        };

        await tx
          .update(chargeSessions)
          .set({
            ...after,
            updatedAt: new Date(),
          })
          .where(eq(chargeSessions.id, charge.id));

        await recordImportChange(tx, {
          importRunId,
          entityType: "charge_session",
          entityId: charge.id,
          action: "update",
          before,
          after,
          metadata: {
            source: "enbw_pdf_invoice",
            invoiceId,
            invoiceItemId: insertedItem[0]!.id,
          },
        });

        costAppliedCount++;
      }
    }

    await completeImportRun(tx, importRunId, {
      total: 1 + invoice.charges.length,
      invoiceCount: 1,
      itemCount: invoice.charges.length,
      matchedCount,
      costAppliedCount,
    });

    return {
      status: "imported" as const,
      invoiceId,
      importRunId,
      itemCount: invoice.charges.length,
      matchedCount,
      costApplied: costAppliedCount,
    };
  });
}
