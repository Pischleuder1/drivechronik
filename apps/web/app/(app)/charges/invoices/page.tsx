import Link from "next/link";
import { and, desc, eq, gte, lt } from "drizzle-orm";
import { getLocale, getTranslations } from "next-intl/server";

import {
  providerPdfInvoiceItems,
  providerPdfInvoices,
  chargeSessions,
  teslaPdfInvoices,
} from "@drivechronik/db";
import { formatKwh } from "@drivechronik/core";

import { db } from "../../../../lib/db";
import { todayInAppTz } from "../../../../lib/day";
import { isValidMonthParam } from "../../../../lib/exports/params";
import { PageHeader } from "../../../../components/ui/PageHeader";
import { ProviderBrandMark } from "../../../../components/ProviderBrandMark";

export const dynamic = "force-dynamic";

interface InvoiceRow {
  provider: "tesla" | "enbw";
  id: number;
  invoiceNumber: string;
  invoiceDate: string;
  eventDate: string;
  location: string;
  energyKwh: number;
  totalGross: string;
  currency: string;
  pdfHref: string;
}

function currentMonth(): string {
  return todayInAppTz().slice(0, 7);
}

function nextMonth(month: string): string {
  const [year, value] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year!, value!, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

function money(value: string, currency: string, locale: string): string {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return value;
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: currency.trim() || "EUR",
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const t = await getTranslations("charges.invoiceOverview");
  const locale = await getLocale();
  const params = await searchParams;
  const month =
    params.month && isValidMonthParam(params.month)
      ? params.month
      : currentMonth();
  const start = `${month}-01`;
  const end = nextMonth(month);

  const [teslaRows, enbwRows] = await Promise.all([
    db
      .select({
        id: teslaPdfInvoices.id,
        invoiceNumber: teslaPdfInvoices.invoiceNumber,
        invoiceDate: teslaPdfInvoices.invoiceDate,
        eventDate: teslaPdfInvoices.eventDate,
        stationName: teslaPdfInvoices.stationName,
        energyKwh: teslaPdfInvoices.billedEnergyKwh,
        totalGross: teslaPdfInvoices.totalGross,
        currency: teslaPdfInvoices.currency,
      })
      .from(teslaPdfInvoices)
      .innerJoin(
        chargeSessions,
        eq(chargeSessions.id, teslaPdfInvoices.chargeSessionId),
      )
      .where(
        and(
          gte(teslaPdfInvoices.eventDate, start),
          lt(teslaPdfInvoices.eventDate, end),
        ),
      )
      .orderBy(desc(teslaPdfInvoices.eventDate)),
    db
      .select({
        id: providerPdfInvoices.id,
        invoiceNumber: providerPdfInvoices.invoiceNumber,
        invoiceDate: providerPdfInvoices.invoiceDate,
        eventDate: providerPdfInvoiceItems.eventDate,
        stationAddress: providerPdfInvoiceItems.stationAddress,
        city: providerPdfInvoiceItems.city,
        energyKwh: providerPdfInvoiceItems.energyKwh,
        totalGross: providerPdfInvoices.totalGross,
        currency: providerPdfInvoices.currency,
      })
      .from(providerPdfInvoiceItems)
      .innerJoin(
        providerPdfInvoices,
        eq(providerPdfInvoices.id, providerPdfInvoiceItems.invoiceId),
      )
      .where(
        and(
          gte(providerPdfInvoiceItems.eventDate, start),
          lt(providerPdfInvoiceItems.eventDate, end),
        ),
      )
      .orderBy(desc(providerPdfInvoiceItems.eventDate)),
  ]);

  const entries: InvoiceRow[] = teslaRows.map((row) => ({
    provider: "tesla",
    id: row.id,
    invoiceNumber: row.invoiceNumber,
    invoiceDate: row.invoiceDate,
    eventDate: row.eventDate,
    location: row.stationName,
    energyKwh: Number(row.energyKwh),
    totalGross: row.totalGross,
    currency: row.currency,
    pdfHref: `/api/tesla-invoices/${row.id}`,
  }));

  const enbwByInvoice = new Map<number, InvoiceRow>();
  for (const row of enbwRows) {
    const existing = enbwByInvoice.get(row.id);
    if (existing) {
      existing.energyKwh += Number(row.energyKwh);
      const location = `${row.stationAddress}, ${row.city}`;
      if (!existing.location.split(" · ").includes(location)) {
        existing.location += ` · ${location}`;
      }
      if (row.eventDate < existing.eventDate) existing.eventDate = row.eventDate;
      continue;
    }
    enbwByInvoice.set(row.id, {
      provider: "enbw",
      id: row.id,
      invoiceNumber: row.invoiceNumber,
      invoiceDate: row.invoiceDate,
      eventDate: row.eventDate,
      location: `${row.stationAddress}, ${row.city}`,
      energyKwh: Number(row.energyKwh),
      totalGross: row.totalGross,
      currency: row.currency,
      pdfHref: `/api/provider-invoices/${row.id}`,
    });
  }
  entries.push(...enbwByInvoice.values());
  entries.sort((a, b) => b.eventDate.localeCompare(a.eventDate));

  return (
    <main className="space-y-4">
      <Link
        href={`/charges?month=${month}`}
        className="text-sm text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white"
      >
        ← {t("back")}
      </Link>

      <PageHeader
        visual="document"
        title={t("title")}
        subtitle={t("subtitle")}
      />

      <form
        action="/charges/invoices"
        className="flex flex-wrap items-end gap-3 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-neutral-900"
      >
        <label className="text-sm">
          <span className="mb-1 block text-xs font-medium text-neutral-500 dark:text-neutral-400">
            {t("month")}
          </span>
          <input
            type="month"
            name="month"
            defaultValue={month}
            className="rounded-lg border border-neutral-200 bg-white px-3 py-2 dark:border-neutral-700 dark:bg-neutral-950"
          />
        </label>
        <button className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800">
          {t("month")}
        </button>
      </form>

      {entries.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-neutral-300 p-6 text-sm text-neutral-500 dark:border-neutral-700 dark:text-neutral-400">
          {t("empty")}
        </p>
      ) : (
        <div className="space-y-3">
          {entries.map((invoice) => (
            <article
              key={`${invoice.provider}-${invoice.id}`}
              className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-neutral-900"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex min-w-0 items-start gap-3">
                  <ProviderBrandMark
                    provider={invoice.provider}
                    className={
                      invoice.provider === "tesla"
                        ? "h-10 w-10 rounded-lg bg-neutral-100 p-2 dark:bg-neutral-800"
                        : "h-10 w-10 rounded-lg bg-blue-50 p-2 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                    }
                  />
                  <div className="min-w-0">
                    <h2 className="break-all font-semibold">
                      {invoice.provider === "tesla" ? "Tesla" : "EnBW"} ·{" "}
                      {invoice.invoiceNumber}
                    </h2>
                    <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
                      {t("invoiceDate")}: {invoice.invoiceDate}
                    </p>
                  </div>
                </div>
                <a
                  href={invoice.pdfHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-lg border border-neutral-300 px-3 py-2 text-sm font-medium hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
                >
                  {t("openPdf")}
                </a>
              </div>

              <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-neutral-500 dark:text-neutral-400">{t("eventDate")}</dt>
                  <dd className="font-medium">{invoice.eventDate}</dd>
                </div>
                <div>
                  <dt className="text-neutral-500 dark:text-neutral-400">{t("location")}</dt>
                  <dd className="font-medium">{invoice.location}</dd>
                </div>
                <div>
                  <dt className="text-neutral-500 dark:text-neutral-400">{t("energy")}</dt>
                  <dd className="font-medium tabular-nums">{formatKwh(invoice.energyKwh)}</dd>
                </div>
                <div>
                  <dt className="text-neutral-500 dark:text-neutral-400">{t("amount")}</dt>
                  <dd className="font-medium tabular-nums">
                    {money(invoice.totalGross, invoice.currency, locale)}
                  </dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
