import { notFound } from "next/navigation";
import Link from "next/link";
import { getShortDriveLimitMeters } from "../../../../lib/appSettings";
import { partitionShortDrives } from "../../../../lib/shortDriveFilter";
import { getLocale, getTranslations } from "next-intl/server";
import { CalendarDays, Car, Clock3, Download, Route, Zap } from "lucide-react";
import { formatDuration, formatKm, formatKwh } from "@drivechronik/core";
import { APP_TIMEZONE } from "../../../../lib/config";
import {
  formatLongDate,
  isValidDateParam,
  shiftDate,
  todayInAppTz,
} from "../../../../lib/day";
import { getAllTags, getDayTimeline, getVehicles } from "../../../../lib/queries";
import { getActiveVehicle } from "../../../../lib/activeVehicle";
import { getParkLossForSessions } from "../../../../lib/parkAnalytics";
import { buttonClasses } from "../../../../components/ui/Button";
import { EmptyState } from "../../../../components/ui/EmptyState";
import { PageHeader } from "../../../../components/ui/PageHeader";
import { Panel } from "../../../../components/ui/Panel";
import {
  BulkSelectionProvider,
  SelectionToggle,
} from "../../../../components/bulkSelection";
import { DateNav } from "./DateNav";
import { MobileDayHero } from "./MobileDayHero";
import { Timeline } from "./Timeline";

import { NoVehicleState } from "../../../../components/NoVehicleState";
export const dynamic = "force-dynamic";

export default async function DayPage({
  params,
  searchParams,
}: {
  params: Promise<{ date: string }>;
  searchParams: Promise<{
    showShort?: string | string[];
  }>;
}) {
  const [t, locale] = await Promise.all([
    getTranslations("day"),
    getLocale(),
  ]);
  const { date } = await params;
  if (!isValidDateParam(date)) notFound();

  const today = todayInAppTz();
  const current = await getActiveVehicle();

  if (!current) {
    return (
      <div className="w-full">
        <Panel padding="sm">
          <PageHeader
            visual="gps"
            title={t("pageTitle")}
            className="mb-4"
          />
          <DateNav
            date={date}
            longLabel={formatLongDate(date, locale)}
            prevDate={shiftDate(date, -1)}
            nextDate={shiftDate(date, 1)}
            today={today}
          />
        </Panel>
        <div className="mt-6">
          <NoVehicleState />
        </div>
      </div>
    );
  }

  const vehicles = await getVehicles();

  const [timeline, shortDriveLimit, query] =
    await Promise.all([
      getDayTimeline(current.id, date),
      getShortDriveLimitMeters(),
      searchParams,
    ]);

  const showShortDrives = query.showShort === "1";

  const { visible, short } = partitionShortDrives(
    timeline.drives,
    shortDriveLimit,
  );

  // Nur die Anzeige filtern.
  // Die originale Timeline bleibt fuer alle Summen erhalten.
  const visibleTimeline = {
    ...timeline,
    drives: showShortDrives
      ? timeline.drives
      : visible,
  };
  const parkLossById = await getParkLossForSessions(
    timeline.parks.map((p) => p.id),
  );
  const allTags = await getAllTags();
  const tagOptions = allTags.map((t) => ({
    id: t.id,
    name: t.name,
    color: t.color,
  }));
  const driveIds = visibleTimeline.drives.map((d) => d.id);
  const now = Date.now();

  // Day totals (drives only).
  const driveCount = timeline.drives.length;
  const totalKm = timeline.drives.reduce(
    (sum, d) => sum + (d.distanceKm ?? 0),
    0,
  );
  const totalDriveSeconds = timeline.drives.reduce(
    (sum, d) => sum + (d.durationSeconds ?? 0),
    0,
  );
  const totalEnergy = timeline.drives.reduce(
    (sum, d) => sum + (d.consumedEnergyKwh ?? 0),
    0,
  );
  const anyEstimated = timeline.drives.some((d) => d.energyIsEstimated);

  const isEmpty =
    timeline.drives.length === 0 &&
    timeline.parks.length === 0 &&
    timeline.charges.length === 0;

  return (
    <div className="mobile-day-page -mx-4 -mt-4 min-h-dvh bg-[#f4f6f8] px-4 pt-4 md:mx-0 md:mt-0 md:min-h-0 md:bg-transparent md:px-0 md:pt-0">
      <div className="md:hidden">
        <MobileDayHero
          vehicles={vehicles.map((vehicle) => ({
            id: vehicle.id,
            displayName: vehicle.displayName,
          }))}
          initialVehicleId={current.id}
          displayName={current.displayName}
          pageTitle={t("pageTitle")}
        />

        <div className="relative z-10 -mt-8">
          <DateNav
            date={date}
            longLabel={formatLongDate(date, locale)}
            prevDate={shiftDate(date, -1)}
            nextDate={shiftDate(date, 1)}
            today={today}
            exportCsvHref={`/api/export/day/${date}?format=csv&vehicle=${current.id}`}
            exportPdfHref={`/api/export/day/${date}?format=pdf&vehicle=${current.id}`}
          />
        </div>

        <div className="mt-2 grid grid-cols-2 gap-2">
          <section className="rounded-[18px] border border-neutral-200 bg-white px-3 py-2.5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-neutral-500">
                {t("mobileSummary.drives")}
              </span>
              <Car aria-hidden size={15} className="text-blue-500" />
            </div>

            <p className="mt-1.5 text-[16px] font-semibold leading-tight tabular-nums text-neutral-950">
              {driveCount}
            </p>
          </section>

          <section className="rounded-[18px] border border-neutral-200 bg-white px-3 py-2.5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-neutral-500">
                {t("mobileSummary.distance")}
              </span>
              <Route aria-hidden size={15} className="text-blue-500" />
            </div>

            <p className="mt-1.5 text-[16px] font-semibold leading-tight tabular-nums text-neutral-950">
              {formatKm(totalKm)}
            </p>
          </section>

          <section className="rounded-[18px] border border-neutral-200 bg-white px-3 py-2.5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-neutral-500">
                {t("mobileSummary.duration")}
              </span>
              <Clock3 aria-hidden size={15} className="text-violet-500" />
            </div>

            <p className="mt-1.5 text-[16px] font-semibold leading-tight tabular-nums text-neutral-950">
              {formatDuration(totalDriveSeconds)}
            </p>
          </section>

          <section className="rounded-[18px] border border-neutral-200 bg-white px-3 py-2.5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-neutral-500">
                {t("mobileSummary.energy")}
              </span>
              <Zap aria-hidden size={15} className="text-amber-500" />
            </div>

            <p className="mt-1.5 text-[16px] font-semibold leading-tight tabular-nums text-neutral-950">
              {totalEnergy > 0 ? formatKwh(totalEnergy) : "–"}
            </p>
          </section>
        </div>


      </div>

      <div className="hidden md:block">
      <Panel padding="sm">
        <PageHeader
          visual="gps"
          title={t("pageTitle")}
          className="mb-4"
        />
        <DateNav
          date={date}
          longLabel={formatLongDate(date, locale)}
          prevDate={shiftDate(date, -1)}
          nextDate={shiftDate(date, 1)}
          today={today}
        />

        <div className="mt-3 flex items-center justify-end gap-1.5 border-t border-neutral-100 pt-3 dark:border-neutral-800">
          <a
            href={`/api/export/day/${date}?format=csv&vehicle=${current.id}`}
            className={buttonClasses("ghost", "sm")}
          >
            <Download aria-hidden size={14} />
            CSV
          </a>
          <a
            href={`/api/export/day/${date}?format=pdf&vehicle=${current.id}`}
            className={buttonClasses("ghost", "sm")}
          >
            <Download aria-hidden size={14} />
            PDF
          </a>
        </div>

      </Panel>
      </div>

      <div className="mt-3 md:mt-6">
        {isEmpty ? (
          <EmptyState
            icon={CalendarDays}
            title={t("emptyTitle")}
            hint={t("emptyHint")}
          />
        ) : (
          <BulkSelectionProvider
            key={`${date}-${showShortDrives}-${shortDriveLimit}`}
            allIds={driveIds}
            tags={tagOptions}
          >
            {short.length > 0 && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-900">
                <div>
                  <p className="font-medium text-neutral-700 dark:text-neutral-200">
                    {t(
                      showShortDrives
                        ? "shortDriveFilter.shown"
                        : "shortDriveFilter.hidden",
                      {
                        count: short.length,
                        meters: shortDriveLimit,
                      },
                    )}
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    {t("shortDriveFilter.totals")}
                  </p>
                </div>

                <Link
                  href={
                    showShortDrives
                      ? `/day/${date}`
                      : `/day/${date}?showShort=1`
                  }
                  scroll={false}
                  className={buttonClasses("secondary", "sm")}
                >
                  {t(
                    showShortDrives
                      ? "shortDriveFilter.hide"
                      : "shortDriveFilter.show",
                  )}
                </Link>
              </div>
            )}
            {driveIds.length > 0 && (
              <div className="mb-3 flex items-center justify-end">
                <SelectionToggle />
              </div>
            )}

            <Timeline
              timeline={visibleTimeline}
              tz={APP_TIMEZONE}
              now={now}
              parkLossById={parkLossById}
            />

            <div
              className="hidden mt-6 border-t border-neutral-200 pt-4 md:block dark:border-neutral-800"
              data-testid="day-totals"
            >
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium text-neutral-700 dark:text-neutral-300">
                <span>{t("driveCount", { count: driveCount })}</span>
                <span aria-hidden>·</span>
                <span className="tabular-nums">{formatKm(totalKm)}</span>
                <span aria-hidden>·</span>
                <span className="tabular-nums">
                  {formatDuration(totalDriveSeconds)} {t("driveTime")}
                </span>
                {totalEnergy > 0 && (
                  <>
                    <span aria-hidden>·</span>
                    <span className="tabular-nums">
                      {formatKwh(totalEnergy)}
                      {anyEstimated ? ` (${t("estimated")})` : ""}
                    </span>
                  </>
                )}
              </div>
              {anyEstimated && (
                <p className="mt-1 text-xs text-neutral-400 dark:text-neutral-500">
                  {t("estimatedLegend")}
                </p>
              )}
            </div>
          </BulkSelectionProvider>
        )}
      </div>
    </div>
  );
}
