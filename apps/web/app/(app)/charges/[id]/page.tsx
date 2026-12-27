import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import {
  chargeSessions,
  places,
  teslaChargingRecords,
  teslaPdfInvoices,
} from "@drivechronik/db";
import {
  formatDuration,
  formatKwh,
  formatPlaceLabel,
  formatSoc,
  formatTemp,
  formatTimeRange,
} from "@drivechronik/core";
import { db } from "../../../../lib/db";
import { APP_TIMEZONE } from "../../../../lib/config";
import { formatLongDate } from "../../../../lib/day";
import {
  getAllTags,
  getAuditLogFor,
  getChargeSessionById,
  getVehicles,
} from "../../../../lib/queries";
import { getActiveVehicleId } from "../../../../lib/activeVehicle";
import {
  getChargeCurve,
  MIN_CHARGE_CURVE_POINTS,
} from "../../../../lib/chargeCurve";
import { AnnotationForm } from "./AnnotationForm";
import { TagManager } from "./TagManager";
import { AuditLogList } from "../../drives/[id]/AuditLogList";
import { ChargeChart } from "./ChargeChart";
import { ChargeMapLoader } from "./ChargeMapLoader";
import {
  TeslaInvoiceUpload,
  TeslaInvoiceDocument,
} from "../../../../components/TeslaInvoiceUpload";
import {
  isTeslaSupercharger,
} from "../../../../lib/teslaInvoiceMatch";
import { PageHeader } from "../../../../components/ui/PageHeader";
import { Panel } from "../../../../components/ui/Panel";
import { StatusBadge } from "../../../../components/ui/StatusBadge";
import { MobileRecordDetailHero } from "../../../../components/MobileRecordDetailHero";

export const dynamic = "force-dynamic";

/**
 * Kosten-Provenance (cost_source) + Ortspreis für die "automatisch (…)"
 * Anzeige in AnnotationForm — getChargeSessionById (lib/queries.ts, nicht
 * Teil dieser Aufgabe) liefert diese Felder nicht, daher hier separat.
 */
async function getChargeCostMeta(chargeSessionId: number) {
  const rows = await db
    .select({
      costSource: chargeSessions.costSource,
      pricePerKwh: places.electricityPricePerKwh,
      priceCurrency: places.electricityPriceCurrency,
    })
    .from(chargeSessions)
    .leftJoin(places, eq(chargeSessions.placeId, places.id))
    .where(eq(chargeSessions.id, chargeSessionId))
    .limit(1);
  return rows[0] ?? null;
}

async function getTeslaChargingRecord(chargeSessionId: number) {
  const rows = await db
    .select({
      id: teslaChargingRecords.id,
      chargeStartTime: teslaChargingRecords.chargeStartTime,
      siteLocationName: teslaChargingRecords.siteLocationName,
      energyKwh: teslaChargingRecords.energyKwh,
      vatRaw: teslaChargingRecords.vatRaw,
      totalExVat: teslaChargingRecords.totalExVat,
      totalIncVat: teslaChargingRecords.totalIncVat,
      currency: teslaChargingRecords.currency,
      invoiceNumber: teslaChargingRecords.invoiceNumber,
      status: teslaChargingRecords.status,
      invoiceUrl: teslaChargingRecords.invoiceUrl,
    })
    .from(teslaChargingRecords)
    .where(eq(teslaChargingRecords.chargeSessionId, chargeSessionId))
    .orderBy(desc(teslaChargingRecords.chargeStartTime))
    .limit(1);

  return rows[0] ?? null;
}

async function getTeslaPdfInvoice(chargeSessionId: number) {
  const rows = await db
    .select({
      id: teslaPdfInvoices.id,
      invoiceNumber: teslaPdfInvoices.invoiceNumber,
      invoiceDate: teslaPdfInvoices.invoiceDate,
      eventDate: teslaPdfInvoices.eventDate,
      stationName: teslaPdfInvoices.stationName,
      billedEnergyKwh: teslaPdfInvoices.billedEnergyKwh,
      totalNet: teslaPdfInvoices.totalNet,
      totalVat: teslaPdfInvoices.totalVat,
      totalGross: teslaPdfInvoices.totalGross,
      currency: teslaPdfInvoices.currency,
      matchKind: teslaPdfInvoices.matchKind,
      costApplied: teslaPdfInvoices.costApplied,
    })
    .from(teslaPdfInvoices)
    .where(eq(
      teslaPdfInvoices.chargeSessionId,
      chargeSessionId,
    ))
    .limit(1);

  return rows[0] ?? null;
}

function formatTeslaAmount(
  value: string | null,
  currency: string | null,
  locale: string,
): string {
  if (value == null) return "—";

  const amount = Number(value);
  if (!Number.isFinite(amount)) return value;

  if (currency) {
    try {
      return new Intl.NumberFormat(locale, {
        style: "currency",
        currency,
      }).format(amount);
    } catch {
      // Bei unbekanntem Währungscode auf normale Betragsanzeige zurückfallen.
    }
  }

  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);

  return currency ? `${formatted} ${currency}` : formatted;
}

function safeTeslaInvoiceUrl(value: string | null): string | null {
  if (!value) return null;

  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function Card({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Panel
      className="mt-6"
      title={title}
    >
      {children}
    </Panel>
  );
}

/** Renders a Date as a YYYY-MM-DD in APP_TIMEZONE for the day-view link. */
function toDateParam(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: APP_TIMEZONE,
  }).format(date);
}

function roundCoord(coord: number): string {
  return coord.toFixed(6);
}

export default async function ChargeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [t, tCommon, locale] = await Promise.all([
    getTranslations("charges"),
    getTranslations("common"),
    getLocale(),
  ]);
  const { id } = await params;
  const chargeId = Number(id);
  if (!Number.isInteger(chargeId) || chargeId <= 0) notFound();

  const charge = await getChargeSessionById(chargeId);
  if (!charge) notFound();

  const CHARGER_TYPE_LABEL: Record<"ac" | "dc", string> = {
    ac: t("detail.chargerType.ac"),
    dc: t("detail.chargerType.dc"),
  };

  const [
    auditEntries,
    allTags,
    curvePoints,
    costMeta,
    teslaChargingRecord,
    teslaPdfInvoice,
    vehicles,
    activeVehicleId,
  ] = await Promise.all([
    getAuditLogFor("charge_session", chargeId),
    getAllTags(),
    getChargeCurve(chargeId),
    getChargeCostMeta(chargeId),
    getTeslaChargingRecord(chargeId),
    getTeslaPdfInvoice(chargeId),
    getVehicles(),
    getActiveVehicleId(),
  ]);

  const placeLabel = formatPlaceLabel(charge.placeName, charge.address, charge.lat, charge.lon);
  const dateStr = toDateParam(charge.startTime);
  const location =
    charge.lat != null && charge.lon != null ? { lat: charge.lat, lon: charge.lon } : null;
  const newPlaceHref = location
    ? `/places/new?lat=${roundCoord(location.lat)}&lon=${roundCoord(location.lon)}`
    : null;

  const kennzahlen: Array<[string, React.ReactNode]> = [
    [
      t("detail.metrics.energyAdded"),
      charge.energyAddedKwh != null ? formatKwh(charge.energyAddedKwh, { sign: true }) : "—",
    ],
    [
      t("detail.metrics.energyUsed"),
      charge.energyUsedKwh != null ? formatKwh(charge.energyUsedKwh) : "—",
    ],
    [
      t("detail.metrics.soc"),
      `${charge.startSoc != null ? formatSoc(charge.startSoc) : "—"} → ${charge.endSoc != null ? formatSoc(charge.endSoc) : "—"}`,
    ],
    [
      t("detail.metrics.maxPower"),
      charge.maxPowerKw != null ? `${charge.maxPowerKw.toFixed(1)} kW` : "—",
    ],
    [
      t("detail.metrics.avgPower"),
      charge.avgPowerKw != null ? `${charge.avgPowerKw.toFixed(1)} kW` : "—",
    ],
    [t("detail.metrics.type"), charge.chargerType != null ? CHARGER_TYPE_LABEL[charge.chargerType] : "—"],
    [
      t("detail.metrics.duration"),
      charge.durationSeconds != null ? formatDuration(charge.durationSeconds) : "—",
    ],
    [t("detail.metrics.address"), charge.address ?? "—"],
  ];

  if (charge.outsideTempAvg != null) {
    kennzahlen.push([t("detail.metrics.outsideTempAvg"), formatTemp(charge.outsideTempAvg)]);
  }

  const teslaInvoiceUrl = safeTeslaInvoiceUrl(
    teslaChargingRecord?.invoiceUrl ?? null,
  );

  const teslaRawStatus = teslaChargingRecord?.status?.trim() ?? null;
  const teslaStatus = teslaRawStatus?.toUpperCase();

  const teslaStatusLabel =
    teslaStatus === "PAID"
      ? t("detail.tesla.statusPaid")
      : teslaStatus === "OPEN" || teslaStatus === "PENDING"
        ? t("detail.tesla.statusOpen")
        : teslaRawStatus ?? "—";

  return (
    <div className="mobile-charge-detail-page -mx-4 -mt-4 min-h-dvh bg-[#f4f6f8] px-4 pt-4 md:mx-0 md:mt-0 md:min-h-0 md:bg-transparent md:px-0 md:pt-0">
      <MobileRecordDetailHero
        vehicles={vehicles.map((vehicle) => ({
          id: vehicle.id,
          displayName: vehicle.displayName,
        }))}
        initialVehicleId={activeVehicleId}
        title={placeLabel}
        subtitle={`${formatLongDate(dateStr, locale)} · ${formatTimeRange(
          charge.startTime,
          charge.endTime,
          APP_TIMEZONE,
        )}`}
        backHref="/charges"
        backLabel={tCommon("actions.back")}
        mode="charge"
        badge={
          charge.chargerType ? (
            <StatusBadge
              tone={charge.chargerType === "dc" ? "violet" : "sky"}
            >
              {CHARGER_TYPE_LABEL[charge.chargerType]}
            </StatusBadge>
          ) : undefined
        }
      />

      <div className="hidden md:block">
        <Link
          href="/charges"
          className="inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white"
        >
          <ChevronLeft aria-hidden size={16} />
          {tCommon("actions.back")}
        </Link>

        <PageHeader
          visual="charge"
          className="mt-3"
          title={placeLabel}
          subtitle={
            <>
              {formatLongDate(dateStr, locale)} ·{" "}
              {formatTimeRange(
                charge.startTime,
                charge.endTime,
                APP_TIMEZONE,
              )}
            </>
          }
          actions={
            charge.chargerType ? (
              <StatusBadge
                tone={charge.chargerType === "dc" ? "violet" : "sky"}
              >
                {CHARGER_TYPE_LABEL[charge.chargerType]}
              </StatusBadge>
            ) : undefined
          }
        />
      </div>

      <Link
        href={`/day/${dateStr}`}
        className="mt-2 inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-neutral-900 hover:underline dark:text-neutral-400 dark:hover:text-white"
      >
        {t("detail.toDayView", { date: dateStr })}
        <ChevronRight aria-hidden size={14} />
      </Link>

      {location && (
        <Card title={t("detail.location.title")}>
          <ChargeMapLoader lat={location.lat} lon={location.lon} />
          <div className="mt-3 flex flex-col gap-1 text-sm sm:flex-row sm:items-center sm:justify-between">
            {charge.address && (
              <p className="text-neutral-500 dark:text-neutral-400">{charge.address}</p>
            )}
            {!charge.placeName && newPlaceHref && (
              <Link
                href={newPlaceHref}
                className="text-neutral-500 underline-offset-2 hover:text-neutral-900 hover:underline dark:text-neutral-400 dark:hover:text-white"
              >
                {t("detail.location.createPlace")}
              </Link>
            )}
          </div>
        </Card>
      )}

      <Card title={t("detail.metrics.title")}>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
          {kennzahlen.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 text-sm">
              <dt className="text-neutral-500 dark:text-neutral-400">{label}</dt>
              <dd className="text-right font-medium tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </Card>

      {(
        teslaPdfInvoice ||
        (charge.endTime != null &&
          isTeslaSupercharger(charge))
      ) && (
        <Card title={t("detail.pdf.title")}>
          {teslaPdfInvoice ? (
            <TeslaInvoiceDocument
              invoice={teslaPdfInvoice}
              energyUsedKwh={charge.energyUsedKwh}
            />
          ) : (
            <TeslaInvoiceUpload
              chargeSessionId={charge.id}
            />
          )}
        </Card>
      )}

      {teslaChargingRecord && (
        <Card title={t("detail.tesla.title")}>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
            <div className="flex justify-between gap-4 text-sm">
              <dt className="text-neutral-500 dark:text-neutral-400">
                {t("detail.tesla.invoiceNumber")}
              </dt>
              <dd className="text-right font-medium">
                {teslaChargingRecord.invoiceNumber ?? "—"}
              </dd>
            </div>

            <div className="flex justify-between gap-4 text-sm">
              <dt className="text-neutral-500 dark:text-neutral-400">
                {t("detail.tesla.amount")}
              </dt>
              <dd className="text-right font-medium tabular-nums">
                {formatTeslaAmount(
                  teslaChargingRecord.totalIncVat,
                  teslaChargingRecord.currency,
                  locale,
                )}
              </dd>
            </div>

            <div className="flex justify-between gap-4 text-sm">
              <dt className="text-neutral-500 dark:text-neutral-400">
                {t("detail.tesla.vat")}
              </dt>
              <dd className="text-right font-medium tabular-nums">
                {teslaChargingRecord.vatRaw ?? "—"}
              </dd>
            </div>

            <div className="flex justify-between gap-4 text-sm">
              <dt className="text-neutral-500 dark:text-neutral-400">
                {t("detail.tesla.status")}
              </dt>
              <dd className="text-right font-medium">
                {teslaStatusLabel}
              </dd>
            </div>

            <div className="flex justify-between gap-4 text-sm">
              <dt className="text-neutral-500 dark:text-neutral-400">
                {t("detail.tesla.location")}
              </dt>
              <dd className="text-right font-medium">
                {teslaChargingRecord.siteLocationName ?? "—"}
              </dd>
            </div>

            <div className="flex justify-between gap-4 text-sm">
              <dt className="text-neutral-500 dark:text-neutral-400">
                {t("detail.tesla.energy")}
              </dt>
              <dd className="text-right font-medium tabular-nums">
                {teslaChargingRecord.energyKwh != null
                  ? formatKwh(teslaChargingRecord.energyKwh)
                  : "—"}
              </dd>
            </div>
          </dl>

          {teslaInvoiceUrl && (
            <a
              href={teslaInvoiceUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-4 inline-flex items-center rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              {t("detail.tesla.openInvoice")}
            </a>
          )}
        </Card>
      )}

      <Card title={t("detail.curve.title")}>
        <p className="mb-3 text-xs text-neutral-500 dark:text-neutral-400">
          {t("detail.curve.pointCount", { count: curvePoints.length })}
        </p>
        {/* Auf plottbare Punkte gaten, nicht auf Rohzeilen — power_kw ist
            nullable und der Chart filtert vor dem Zeichnen (Codex-Finding). */}
        {curvePoints.filter((p) => p.powerKw != null).length >= MIN_CHARGE_CURVE_POINTS ? (
          <ChargeChart
            points={curvePoints}
            avgPowerKw={charge.avgPowerKw}
            maxPowerKw={charge.maxPowerKw}
          />
        ) : (
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            {t("detail.curve.noData")}
          </p>
        )}
      </Card>

      <Card title={t("detail.postProcessing.title")}>
        <AnnotationForm
          key={teslaPdfInvoice?.id ?? "no-pdf"}
          chargeSessionId={charge.id}
          cost={charge.cost}
          currency={charge.currency}
          notes={charge.notes}
          costSource={costMeta?.costSource ?? null}
          autoPricePerKwh={costMeta?.pricePerKwh ?? null}
          autoPriceCurrency={costMeta?.priceCurrency ?? null}
          placeName={charge.placeName}
        />
      </Card>

      <Card title={t("detail.tags.title")}>
        <TagManager
          chargeSessionId={charge.id}
          initialTags={charge.tags}
          allTagNames={allTags.map((t) => t.name)}
        />
      </Card>

      <section className="mt-6 rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
        <details>
          <summary className="cursor-pointer text-sm font-semibold text-neutral-900 dark:text-neutral-100">
            {t("detail.history")}
          </summary>
          <div className="mt-3">
            <AuditLogList entries={auditEntries} />
          </div>
        </details>
      </section>
    </div>
  );
}
