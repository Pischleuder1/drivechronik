"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";

interface InvoiceDetails {
  invoiceNumber: string;
  invoiceDate: string;
  eventDate: string;
  stationName: string;
  currency: string;
  billedEnergyKwh: number | string;
  totalNet: number | string;
  totalVat: number | string;
  totalGross: number | string;
}

interface StoredInvoice extends InvoiceDetails {
  id: number;
  matchKind: string;
  costApplied: boolean;
}

interface PreviewCandidate {
  id: number;
  startTime: string;
  endTime: string | null;
  placeName: string | null;
  address: string | null;
  energyUsedKwh: number | null;
  energyAddedKwh: number | null;
  costWillBeApplied: boolean;
}

interface InvoicePreview {
  invoice: {
    invoiceNumber: string;
    invoiceDate: string;
    eventDate: string;
    stationName: string;
    currency: string;
    energyKwh: number;
    totalNet: number;
    totalVat: number;
    totalGross: number;
    vinSuffix: string;
  };
  pdfSha256: string;
  match: {
    status: string;
    chargeSessionId: number | null;
    candidates: {
      candidateId: number;
      reason: string;
    }[];
  };
  candidates: PreviewCandidate[];
  existing: {
    id: number;
    chargeSessionId: number;
    invoiceNumber: string;
    pdfSha256: string;
  }[];
}

const buttonClass =
  "inline-flex items-center justify-center rounded-lg " +
  "border border-neutral-300 px-4 py-2 text-sm font-medium " +
  "hover:bg-neutral-100 disabled:cursor-not-allowed " +
  "disabled:opacity-40 dark:border-neutral-700 " +
  "dark:hover:bg-neutral-800";

const primaryClass =
  "inline-flex items-center justify-center rounded-lg " +
  "bg-blue-600 px-4 py-2 text-sm font-medium text-white " +
  "hover:bg-blue-700 disabled:cursor-not-allowed " +
  "disabled:opacity-40";

const warningClass =
  "rounded-lg border border-amber-300 bg-amber-50 p-3 " +
  "text-sm text-amber-900 dark:border-amber-900 " +
  "dark:bg-amber-950/30 dark:text-amber-300";

function InvoiceFields({
  invoice,
  energyUsedKwh,
}: {
  invoice: InvoiceDetails;
  energyUsedKwh: number | null;
}) {
  const t = useTranslations("charges.detail.pdf");
  const locale = useLocale();

  const money = (value: string | number) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: invoice.currency,
    }).format(Number(value));

  const energy = (value: string | number | null) =>
    value == null
      ? "—"
      : new Intl.NumberFormat(locale, {
          maximumFractionDigits: 4,
        }).format(Number(value)) + " kWh";

  const date = (value: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeZone: "UTC",
    }).format(new Date(value + "T00:00:00Z"));

  const rows = [
    [t("invoiceNumber"), invoice.invoiceNumber],
    [t("invoiceDate"), date(invoice.invoiceDate)],
    [t("eventDate"), date(invoice.eventDate)],
    [t("station"), invoice.stationName],
    [t("recordedEnergy"), energy(energyUsedKwh)],
    [t("billedEnergy"), energy(invoice.billedEnergyKwh)],
    [t("net"), money(invoice.totalNet)],
    [t("vat"), money(invoice.totalVat)],
    [t("gross"), money(invoice.totalGross)],
  ];

  return (
    <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
      {rows.map(([label, value]) => (
        <div
          key={label}
          className="flex justify-between gap-4 text-sm"
        >
          <dt className="text-neutral-500 dark:text-neutral-400">
            {label}
          </dt>
          <dd className="break-all text-right font-medium tabular-nums">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function TeslaInvoiceDocument({
  invoice,
  energyUsedKwh,
}: {
  invoice: StoredInvoice;
  energyUsedKwh: number | null;
}) {
  const t = useTranslations("charges.detail.pdf");
  const locale = useLocale();

  const billed = Number(invoice.billedEnergyKwh);

  const partial =
    invoice.matchKind === "partial" ||
    (
      energyUsedKwh != null &&
      energyUsedKwh - billed >
        Math.max(0.5, energyUsedKwh * 0.05)
    );

  const effectivePrice =
    energyUsedKwh != null && energyUsedKwh > 0
      ? Number(invoice.totalGross) / energyUsedKwh
      : null;

  return (
    <div className="space-y-4">
      <p className="text-sm font-medium text-green-700 dark:text-green-400">
        {t("stored")}
      </p>

      <InvoiceFields
        invoice={invoice}
        energyUsedKwh={energyUsedKwh}
      />

      {partial && (
        <div className={warningClass}>
          {t("partialNotice")}
        </div>
      )}

      {effectivePrice != null && (
        <p className="text-sm text-neutral-500 dark:text-neutral-400">
          {t("effectivePrice")}:{" "}
          {new Intl.NumberFormat(locale, {
            style: "currency",
            currency: invoice.currency,
            minimumFractionDigits: 2,
            maximumFractionDigits: 4,
          }).format(effectivePrice)}
          /kWh
        </p>
      )}

      <p className="text-sm text-neutral-500 dark:text-neutral-400">
        {invoice.costApplied
          ? t("costApplied")
          : t("costPreserved")}
      </p>

      <div className="flex flex-wrap gap-2">
        <a
          className={buttonClass}
          href={`/api/tesla-invoices/${invoice.id}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t("openPdf")}
        </a>

        <a
          className={buttonClass}
          href={`/api/tesla-invoices/${invoice.id}?download=1`}
        >
          {t("downloadPdf")}
        </a>
      </div>
    </div>
  );
}

export function TeslaInvoiceUpload({
  chargeSessionId: fixedChargeSessionId,
  initialFile,
  onStored,
  onBusyChange,
}: {
  chargeSessionId?: number;
  initialFile?: File;
  onStored?: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const t = useTranslations("charges.detail.pdf");
  const router = useRouter();

  const locale = useLocale();

  const [file, setFile] =
    useState<File | null>(initialFile ?? null);

  const [selectedChargeSessionId, setSelectedChargeSessionId] =
    useState<number | undefined>(fixedChargeSessionId);

  const [checkedChargeSessionId, setCheckedChargeSessionId] =
    useState<number | null>(null);

  const chargeSessionId =
    fixedChargeSessionId ?? selectedChargeSessionId;
  const [preview, setPreview] =
    useState<InvoicePreview | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  const [confirmPartial, setConfirmPartial] =
    useState(false);

  const [confirmAmbiguous, setConfirmAmbiguous] =
    useState(false);

  const candidate = preview?.candidates.find(
    (row) => row.id === chargeSessionId,
  );

  const assessment = preview?.match.candidates.find(
    (row) => row.candidateId === chargeSessionId,
  );

  const isPartial =
    assessment?.reason === "partial_energy";

  const isAmbiguous =
    preview?.match.status === "ambiguous";

  const eligible =
    assessment?.reason === "full_energy" ||
    assessment?.reason === "partial_energy";

  const matchesSelected =
    isAmbiguous ||
    preview?.match.chargeSessionId === chargeSessionId;

  const alreadyStored = preview?.existing.some(
    (row) =>
      row.chargeSessionId === chargeSessionId &&
      row.pdfSha256 === preview.pdfSha256 &&
      row.invoiceNumber === preview.invoice.invoiceNumber,
  );

  const conflict =
    preview != null &&
    preview.existing.length > 0 &&
    !alreadyStored;

  const canImport =
    file != null &&
    preview != null &&
    chargeSessionId != null &&
    checkedChargeSessionId === chargeSessionId &&
    candidate != null &&
    eligible &&
    matchesSelected &&
    !alreadyStored &&
    !conflict &&
    (!isPartial || confirmPartial) &&
    (!isAmbiguous || confirmAmbiguous) &&
    !busy &&
    !success;

  function selectFile(nextFile: File | null) {
    setFile(null);
    setPreview(null);
    setSelectedChargeSessionId(fixedChargeSessionId);
    setCheckedChargeSessionId(null);
    setError("");
    setSuccess(false);
    setConfirmPartial(false);
    setConfirmAmbiguous(false);

    if (!nextFile) return;

    if (!nextFile.name.toLowerCase().endsWith(".pdf")) {
      setError(t("invalidFile"));
      return;
    }

    if (
      nextFile.size === 0 ||
      nextFile.size > 5 * 1024 * 1024
    ) {
      setError(t("invalidSize"));
      return;
    }

    setFile(nextFile);
  }

  function changeBusy(value: boolean) {
    setBusy(value);
    onBusyChange?.(value);
  }

  async function checkInvoice() {
    if (!file || busy || success) return;

    changeBusy(true);
    setError("");
    setPreview(null);
    setCheckedChargeSessionId(null);
    setConfirmPartial(false);
    setConfirmAmbiguous(false);

    try {
      const params = new URLSearchParams({
        mode: "preview",
      });

      if (chargeSessionId != null) {
        params.set(
          "chargeSessionId",
          String(chargeSessionId),
        );
      }

      const response = await fetch(
        `/api/import/tesla-invoice?${params}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/pdf",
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

      if (
        data.mode !== "preview" ||
        typeof data.pdfSha256 !== "string" ||
        !data.invoice ||
        !data.match ||
        !Array.isArray(data.match.candidates) ||
        !Array.isArray(data.existing) ||
        !Array.isArray(data.candidates)
      ) {
        throw new Error(t("requestFailed"));
      }

      const result = data as InvoicePreview;

      setPreview(result);

      const resolvedId =
        chargeSessionId ??
        result.match.chargeSessionId ??
        undefined;

      setSelectedChargeSessionId(resolvedId);

      setCheckedChargeSessionId(
        resolvedId ?? null,
      );

    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : t("requestFailed"),
      );
    } finally {
      changeBusy(false);
    }
  }

  async function importInvoice() {
    if (
      !file ||
      !preview ||
      !canImport ||
      chargeSessionId == null
    ) return;

    changeBusy(true);
    setError("");

    try {
      const params = new URLSearchParams({
        mode: "import",
        chargeSessionId: String(chargeSessionId),
        confirmPartial: String(confirmPartial),
        confirmAmbiguous: String(confirmAmbiguous),
      });

      const response = await fetch(
        `/api/import/tesla-invoice?${params}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/pdf",
            "X-Invoice-Sha256": preview.pdfSha256,
          },
          body: file,
        },
      );

      const data = await response.json();

      if (!response.ok || data.mode !== "import") {
        throw new Error(
          typeof data.error === "string"
            ? data.error
            : t("requestFailed"),
        );
      }

      setSuccess(true);
      onStored?.();
      router.refresh();

    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : t("requestFailed"),
      );
    } finally {
      changeBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {!initialFile && (
        <p className="text-sm text-neutral-500 dark:text-neutral-400">
          {t("uploadDescription")}
        </p>
      )}

      <div className="flex flex-wrap items-end gap-3">
        {!initialFile && (
        <label className="flex min-w-0 flex-col gap-2 text-sm">
          <span>{t("selectFile")}</span>

          <input
            type="file"
            accept=".pdf,application/pdf"
            disabled={busy || success}
            onChange={(event) =>
              selectFile(
                event.target.files?.[0] ?? null,
              )
            }
            className="max-w-full rounded-lg border border-neutral-300 p-2 text-sm dark:border-neutral-700"
          />
        </label>
        )}

        <button
          type="button"
          className={buttonClass}
          disabled={!file || busy || success}
          onClick={checkInvoice}
        >
          {busy ? t("processing") : t("check")}
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="text-sm text-red-600 dark:text-red-400"
        >
          {error}
        </p>
      )}

      {success && (
        <p
          role="status"
          className="text-sm font-medium text-green-700 dark:text-green-400"
        >
          {t("stored")}
        </p>
      )}

      {preview && !success && (
        <div className="space-y-4 border-t border-neutral-200 pt-4 dark:border-neutral-700">
          <h3 className="font-semibold">
            {t("preview")}
          </h3>

          <InvoiceFields
            invoice={{
              ...preview.invoice,
              billedEnergyKwh:
                preview.invoice.energyKwh,
            }}
            energyUsedKwh={
              candidate?.energyUsedKwh ?? null
            }
          />

          <p className="text-sm text-neutral-500">
            {t("vinSuffix")}:{" "}
            ••••{preview.invoice.vinSuffix}
          </p>

          {fixedChargeSessionId == null && (
            <div className="space-y-2">
              <label className="flex flex-col gap-2 text-sm">
                <span className="font-medium">
                  {t("matchingCharge")}
                </span>

                <select
                  className="rounded-lg border border-neutral-300 bg-white p-2 dark:border-neutral-700 dark:bg-neutral-900"
                  value={chargeSessionId ?? ""}
                  disabled={busy}
                  onChange={(event) => {
                    const value = event.target.value;

                    setSelectedChargeSessionId(
                      value ? Number(value) : undefined,
                    );

                    setCheckedChargeSessionId(null);
                    setConfirmPartial(false);
                    setConfirmAmbiguous(false);
                    setError("");
                  }}
                >
                  <option value="">
                    {t("selectCharge")}
                  </option>

                  {preview.candidates
                    .filter((row) =>
                      preview.match.candidates.some(
                        (assessment) =>
                          assessment.candidateId === row.id &&
                          (
                            assessment.reason === "full_energy" ||
                            assessment.reason === "partial_energy"
                          ),
                      ),
                    )
                    .map((row) => (
                      <option key={row.id} value={row.id}>
                        {new Intl.DateTimeFormat(locale, {
                          dateStyle: "medium",
                          timeStyle: "short",
                          timeZone: "Europe/Berlin",
                        }).format(new Date(row.startTime))}
                        {" · "}
                        {row.placeName ?? row.address ?? "—"}
                        {" · "}
                        {row.energyUsedKwh ?? "—"} kWh
                      </option>
                    ))}
                </select>
              </label>

              {chargeSessionId != null &&
                checkedChargeSessionId !== chargeSessionId && (
                  <button
                    type="button"
                    className={buttonClass}
                    disabled={busy}
                    onClick={checkInvoice}
                  >
                    {t("recheckAssignment")}
                  </button>
                )}

              {chargeSessionId != null && (
                <a
                  href={`/charges/${chargeSessionId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-blue-600 hover:underline dark:text-blue-400"
                >
                  {t("openCharge")}
                </a>
              )}
            </div>
          )}

          {alreadyStored && (
            <p className={warningClass}>
              {t("duplicate")}
            </p>
          )}

          {conflict && (
            <p className={warningClass}>
              {t("conflict")}
            </p>
          )}

          {(!eligible || !matchesSelected) && (
            <p className={warningClass}>
              {t("notMatching")}
            </p>
          )}

          {eligible &&
            matchesSelected &&
            checkedChargeSessionId === chargeSessionId &&
            !alreadyStored &&
            !conflict && (
              <>
                {isPartial && (
                  <div className={warningClass}>
                    <p>{t("partialNotice")}</p>

                    <label className="mt-3 flex items-start gap-2">
                      <input
                        type="checkbox"
                        checked={confirmPartial}
                        disabled={busy}
                        onChange={(event) =>
                          setConfirmPartial(
                            event.target.checked,
                          )
                        }
                      />
                      <span>
                        {t("confirmPartial")}
                      </span>
                    </label>
                  </div>
                )}

                {isAmbiguous && (
                  <label className={`${warningClass} flex items-start gap-2`}>
                    <input
                      type="checkbox"
                      checked={confirmAmbiguous}
                      disabled={busy}
                      onChange={(event) =>
                        setConfirmAmbiguous(
                          event.target.checked,
                        )
                      }
                    />
                    <span>
                      {t("confirmAmbiguous")}
                    </span>
                  </label>
                )}

                {candidate && (
                  <p className="text-sm text-neutral-500 dark:text-neutral-400">
                    {candidate.costWillBeApplied
                      ? t("costWillApply")
                      : t("costWillPreserve")}
                  </p>
                )}

                <p className="text-xs text-neutral-500">
                  {t("saveEditsFirst")}
                </p>

                <button
                  type="button"
                  disabled={!canImport}
                  onClick={importInvoice}
                  className={primaryClass}
                >
                  {t("saveInvoice")}
                </button>
              </>
            )}
        </div>
      )}
    </div>
  );
}
