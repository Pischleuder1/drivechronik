"use client";

import { ProviderBrandMark } from "./ProviderBrandMark";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";

interface InvoiceItem {
  lineNumber: number;
  eventDate: string;
  stationAddress: string;
  postalCode: string;
  city: string;
  chargerType: "ac" | "dc";
  energyKwh: number;
  netAmount: number;
  grossAmount: number;
  startTime: string;
  endTime: string;
  durationSeconds: number;
}

interface Candidate {
  id: number;
  startTime: string;
  endTime: string | null;
  chargerType: string | null;
  address: string | null;
  placeName: string | null;
  energyUsedKwh: number | null;
  cost: string | null;
  currency: string | null;
  costSource: string | null;
}

interface PreviewItem {
  item: InvoiceItem;
  match: {
    status: "matched" | "ambiguous" | "unmatched";
    chargeSessionId: number | null;
    candidates: Array<{
      candidateId: number;
      startDifferenceSeconds: number | null;
      endDifferenceSeconds: number | null;
      energyDifferenceKwh: number | null;
      eligible: boolean;
    }>;
  };
  candidates: Candidate[];
}

interface Preview {
  invoice: {
    invoiceNumber: string;
    invoiceDate: string;
    billingMonth: string;
    currency: string;
    totalNet: number;
    totalVat: number;
    totalGross: number;
    charges: InvoiceItem[];
  };
  pdfSha256: string;
  existing: Array<{ id: number }>;
  items: PreviewItem[];
}

const buttonClass =
  "rounded-lg border border-neutral-300 px-3 py-2 text-sm " +
  "font-medium hover:bg-neutral-100 disabled:opacity-50 " +
  "dark:border-neutral-700 dark:hover:bg-neutral-800";

const primaryClass =
  "rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium " +
  "text-white hover:bg-blue-700 disabled:opacity-50";

export function EnbwInvoiceImport() {
  const t = useTranslations("charges.enbwImport");
  const locale = useLocale();
  const router = useRouter();

  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [confirmedPartial, setConfirmedPartial] =
    useState<number[]>([]);
  const [manualMatches, setManualMatches] =
    useState<Record<number, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const isGerman = locale.startsWith("de");

  const money = (value: number, currency = "EUR") =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
    }).format(value);

  const date = (value: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeZone: "UTC",
    }).format(new Date(`${value.slice(0, 10)}T00:00:00Z`));

  async function send(mode: "preview" | "import") {
    if (!file) return;

    setBusy(true);
    setError("");

    try {
      const confirmed = confirmedPartial
        .slice()
        .sort((a, b) => a - b)
        .join(",");

      const query = new URLSearchParams({ mode });
      if (mode === "import" && confirmed) {
        query.set("confirmPartialLines", confirmed);
      }

      if (mode === "import") {
        const manual = Object.entries(manualMatches)
          .map(([line, session]) => `${line}:${session}`)
          .join(",");
        if (manual) query.set("manualMatches", manual);
      }

      const response = await fetch(
        `/api/import/enbw-invoice?${query.toString()}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/pdf",
            ...(mode === "import" && preview
              ? { "x-invoice-sha256": preview.pdfSha256 }
              : {}),
          },
          body: file,
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          typeof data.error === "string"
            ? data.error
            : t("requestFailed"),
        );
      }

      if (mode === "preview") {
        setPreview(data as Preview);
        setConfirmedPartial([]);
        setManualMatches({});
        setSaved(false);
      } else {
        setSaved(true);
        router.refresh();
      }
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : t("requestFailed"),
      );
    } finally {
      setBusy(false);
    }
  }

  function togglePartial(lineNumber: number) {
    setConfirmedPartial((current) =>
      current.includes(lineNumber)
        ? current.filter((value) => value !== lineNumber)
        : [...current, lineNumber],
    );
  }

  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
      <h2 className="flex items-center gap-3 text-lg font-semibold">
        <ProviderBrandMark provider="enbw" className="h-10 w-10 rounded-lg bg-blue-50 p-2 text-blue-700 dark:bg-blue-950 dark:text-blue-300" />
        {t("title")}
      </h2>
      <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
        {t("description")}
      </p>

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
          <span className="font-medium">{t("selectFile")}</span>
          <input
            type="file"
            accept=".pdf,application/pdf"
            disabled={busy}
            onChange={(event) => {
              const selected = event.target.files?.[0] ?? null;
              setFile(selected);
              setPreview(null);
              setConfirmedPartial([]);
              setSaved(false);
              setError("");
            }}
            className="max-w-full rounded-lg border border-neutral-300 p-2 dark:border-neutral-700"
          />
        </label>

        <button
          type="button"
          className={buttonClass}
          disabled={!file || busy}
          onClick={() => void send("preview")}
        >
          {busy ? t("processing") : t("check")}
        </button>
      </div>

      <p className="mt-2 text-xs text-neutral-500">
        {t("limit")}
      </p>

      {error && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {error}
        </p>
      )}

      {saved && (
        <p role="status" className="mt-3 text-sm text-emerald-700">
          {t("saved")}
        </p>
      )}

      {preview && (
        <div className="mt-5 space-y-4 border-t border-neutral-200 pt-4 dark:border-neutral-800">
          <div className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <p>
              <span className="text-neutral-500">{t("invoiceNumber")}: </span>
              <strong>{preview.invoice.invoiceNumber}</strong>
            </p>
            <p>
              <span className="text-neutral-500">{t("invoiceDate")}: </span>
              <strong>{date(preview.invoice.invoiceDate)}</strong>
            </p>
            <p>
              <span className="text-neutral-500">{t("billingMonth")}: </span>
              <strong>{preview.invoice.billingMonth}</strong>
            </p>
            <p>
              <span className="text-neutral-500">{t("gross")}: </span>
              <strong>
                {money(
                  preview.invoice.totalGross,
                  preview.invoice.currency,
                )}
              </strong>
            </p>
          </div>

          {preview.existing.length > 0 && (
            <p role="alert" className="text-sm text-red-600">
              {t("duplicate")}
            </p>
          )}

          {preview.items.length === 0 ? (
            <p className="rounded-lg bg-neutral-50 p-3 text-sm dark:bg-neutral-800">
              {t("noChargingItems")}
            </p>
          ) : (
            <div className="space-y-3">
              {preview.items.map(({ item, match, candidates }) => {
                const selectedSessionId =
                  manualMatches[item.lineNumber] ??
                  match.chargeSessionId;

                const candidate =
                  selectedSessionId === null
                    ? null
                    : candidates.find(
                        (value) =>
                          value.id === selectedSessionId,
                      ) ?? null;

                const assessment =
                  selectedSessionId === null
                    ? null
                    : match.candidates.find(
                        (value) =>
                          value.candidateId === selectedSessionId,
                      ) ?? null;

                const difference =
                  assessment?.energyDifferenceKwh;

                const isPartial =
                  selectedSessionId !== null &&
                  (
                    difference == null ||
                    Math.abs(difference) >
                      Math.max(0.5, item.energyKwh * 0.05)
                  );

                const location =
                  candidate?.placeName ??
                  candidate?.address ??
                  "";

                const time = new Intl.DateTimeFormat(
                  locale,
                  {
                    hour: "2-digit",
                    minute: "2-digit",
                  },
                );

                return (
                  <article
                    key={item.lineNumber}
                    className="rounded-xl border border-neutral-200 p-3 dark:border-neutral-700"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-medium">
                          {item.city} · {date(item.eventDate)}
                        </p>
                        <p className="text-sm text-neutral-500">
                          {item.stationAddress}
                        </p>
                      </div>
                      <p className="text-right text-sm font-semibold tabular-nums">
                        {item.energyKwh.toFixed(3)} kWh ·{" "}
                        {money(item.grossAmount)}
                      </p>
                    </div>

                    <p className="mt-2 text-sm">
                      {candidate
                        ? `${manualMatches[item.lineNumber]
                            ? (isGerman ? "Manuell zugeordnet" : "Manually matched")
                            : t("matched")}: ${location} · ${
                              time.format(new Date(candidate.startTime))
                            } · ID ${candidate.id}`
                        : match.status === "ambiguous"
                          ? t("ambiguous")
                          : t("unmatched")}
                    </p>

                    {candidates.length > 0 && (
                      <label className="mt-3 flex flex-col gap-1 text-sm">
                        <span className="text-neutral-500">
                          {isGerman
                            ? "Ladevorgang (optional manuell wählen)"
                            : "Charging session (optional manual selection)"}
                        </span>
                        <select
                          className="rounded-lg border border-neutral-300 bg-white px-3 py-2 dark:border-neutral-700 dark:bg-neutral-900"
                          value={manualMatches[item.lineNumber] ?? ""}
                          onChange={(event) => {
                            const value = event.target.value;
                            setManualMatches((current) => {
                              const next = { ...current };
                              if (value) {
                                next[item.lineNumber] = Number(value);
                              } else {
                                delete next[item.lineNumber];
                              }
                              return next;
                            });
                          }}
                        >
                          <option value="">
                            {match.status === "matched"
                              ? (isGerman ? "Automatische Zuordnung" : "Automatic match")
                              : (isGerman ? "Nicht zugeordnet" : "Leave unmatched")}
                          </option>
                          {candidates.map((entry) => (
                            <option key={entry.id} value={entry.id}>
                              {entry.placeName ?? entry.address ?? (
                                isGerman ? "Ohne Ortsangabe" : "No location"
                              )}{" "}
                              · {time.format(new Date(entry.startTime))} · ID {entry.id}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

                    {candidate?.costSource === "manual" && (
                      <p className="mt-1 text-sm text-amber-700">
                        {t("manualCostPreserved")}
                      </p>
                    )}

                    {isPartial && (
                      <label className="mt-3 flex items-start gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={confirmedPartial.includes(
                            item.lineNumber,
                          )}
                          onChange={() =>
                            togglePartial(item.lineNumber)
                          }
                        />
                        <span>
                          {isGerman
                            ? "Abweichende Energiemenge geprüft; Teilabrechnung für diese Position bestätigen."
                            : "Energy difference reviewed; confirm this line as partial billing."}
                        </span>
                      </label>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          <button
            type="button"
            className={primaryClass}
            disabled={busy || preview.existing.length > 0}
            onClick={() => void send("import")}
          >
            {busy ? t("processing") : t("save")}
          </button>
        </div>
      )}
    </section>
  );
}
