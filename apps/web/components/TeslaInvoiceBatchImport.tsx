"use client";

import { ProviderBrandMark } from "./ProviderBrandMark";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Panel } from "./ui/Panel";
import { TeslaInvoiceUpload } from "./TeslaInvoiceUpload";

type FileStatus = "pending" | "saved" | "skipped";

interface BatchEntry {
  file: File;
  status: FileStatus;
}

const buttonClass =
  "rounded-lg border border-neutral-300 px-3 py-2 " +
  "text-sm font-medium hover:bg-neutral-100 " +
  "disabled:cursor-not-allowed disabled:opacity-40 " +
  "dark:border-neutral-700 dark:hover:bg-neutral-800";

export function TeslaInvoiceBatchImport() {
  const t = useTranslations("charges.detail.pdf");

  const [entries, setEntries] =
    useState<BatchEntry[]>([]);

  const [activeIndex, setActiveIndex] =
    useState<number | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selectionVersion, setSelectionVersion] =
    useState(0);

  const storedCount = entries.filter(
    (entry) => entry.status === "saved",
  ).length;

  const processedCount = entries.filter(
    (entry) => entry.status !== "pending",
  ).length;

  const active =
    activeIndex == null
      ? null
      : entries[activeIndex] ?? null;

  function selectFiles(files: File[]) {
    if (busy) return;

    setError("");

    if (
      files.length === 0 ||
      files.length > 50 ||
      files.some(
        (file) =>
          !file.name.toLowerCase().endsWith(".pdf") ||
          file.size === 0 ||
          file.size > 5 * 1024 * 1024,
      )
    ) {
      setError(t("batchInvalid"));
      return;
    }

    setEntries(
      files.map((file) => ({
        file,
        status: "pending",
      })),
    );

    setActiveIndex(0);
    setSelectionVersion((value) => value + 1);
  }

  function updateStatus(
    index: number,
    status: FileStatus,
  ) {
    setEntries((previous) =>
      previous.map((entry, position) =>
        position === index
          ? { ...entry, status }
          : entry,
      ),
    );
  }

  function nextInvoice() {
    if (busy) return;

    const start = (activeIndex ?? -1) + 1;

    const next = entries.findIndex(
      (entry, index) =>
        index >= start &&
        entry.status === "pending",
    );

    if (next >= 0) {
      setActiveIndex(next);
      return;
    }

    const remaining = entries.findIndex(
      (entry) => entry.status === "pending",
    );

    setActiveIndex(
      remaining >= 0 ? remaining : null,
    );
  }

  function reset() {
    if (busy) return;

    setEntries([]);
    setActiveIndex(null);
    setError("");
    setSelectionVersion((value) => value + 1);
  }

  return (
    <Panel
      title={
        <span className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
            <ProviderBrandMark provider="tesla" />
          </span>
          {t("batchTitle")}
        </span>
      }
      subtitle={t("batchDescription")}
    >
      <div className="space-y-4">
        {entries.length === 0 && (
          <label className="flex flex-col gap-2 text-sm">
            <span className="font-medium">
              {t("batchSelect")}
            </span>

            <input
              key={selectionVersion}
              type="file"
              multiple
              accept=".pdf,application/pdf"
              disabled={busy}
              onChange={(event) =>
                selectFiles(
                  Array.from(
                    event.target.files ?? [],
                  ),
                )
              }
              className="max-w-full rounded-lg border border-neutral-300 p-2 dark:border-neutral-700"
            />

            <span className="text-xs text-neutral-500">
              {t("batchLimit")}
            </span>
          </label>
        )}

        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}

        {entries.length > 0 && (
          <>
            <div
              role="status"
              className="space-y-2"
            >
              <p className="text-sm font-medium">
                {t("batchProgress", {
                  stored: storedCount,
                  total: entries.length,
                })}
              </p>

              <progress
                className="h-2 w-full accent-emerald-600"
                value={processedCount}
                max={entries.length}
                aria-label={t("batchProgress", {
                  stored: storedCount,
                  total: entries.length,
                })}
              />
            </div>

            <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-neutral-200 p-2 dark:border-neutral-700">
              {entries.map((entry, index) => (
                <button
                  key={index}
                  type="button"
                  disabled={busy}
                  onClick={() => setActiveIndex(index)}
                  aria-pressed={activeIndex === index}
                  className={
                    "flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm " +
                    (
                      activeIndex === index
                        ? "bg-blue-50 dark:bg-blue-950/40"
                        : "hover:bg-neutral-100 dark:hover:bg-neutral-800"
                    )
                  }
                >
                  <span className="min-w-0 break-all">
                    {entry.file.name}
                  </span>

                  <span className={
                    "shrink-0 text-xs " +
                    (
                      entry.status === "saved"
                        ? "text-emerald-600"
                        : "text-neutral-500"
                    )
                  }>
                    {t(entry.status)}
                  </span>
                </button>
              ))}
            </div>

            {active && activeIndex != null && (
              <div className="space-y-4 rounded-lg border border-neutral-200 p-4 dark:border-neutral-700">
                <div>
                  <p className="text-xs text-neutral-500">
                    {t("batchActive")}
                  </p>

                  <h3 className="break-all font-medium">
                    {active.file.name}
                  </h3>
                </div>

                {active.status === "pending" && (
                  <TeslaInvoiceUpload
                    key={`${selectionVersion}-${activeIndex}`}
                    initialFile={active.file}
                    onBusyChange={setBusy}
                    onStored={() =>
                      updateStatus(activeIndex, "saved")
                    }
                  />
                )}

                {active.status === "saved" && (
                  <p className="text-sm font-medium text-emerald-600">
                    {t("stored")}
                  </p>
                )}

                <div className="flex flex-wrap gap-2">
                  {active.status === "pending" && (
                    <button
                      type="button"
                      disabled={busy}
                      className={buttonClass}
                      onClick={() =>
                        updateStatus(activeIndex, "skipped")
                      }
                    >
                      {t("skip")}
                    </button>
                  )}

                  {active.status === "skipped" && (
                    <button
                      type="button"
                      disabled={busy}
                      className={buttonClass}
                      onClick={() =>
                        updateStatus(activeIndex, "pending")
                      }
                    >
                      {t("retry")}
                    </button>
                  )}

                  {!busy &&
                    active.status !== "pending" && (
                      <button
                        type="button"
                        className={buttonClass}
                        onClick={nextInvoice}
                      >
                        {t("next")}
                      </button>
                    )}
                </div>
              </div>
            )}

            {processedCount === entries.length && (
              <p className="text-sm font-medium text-emerald-600">
                {t("batchDone")}
              </p>
            )}

            {processedCount === entries.length && (
              <button
                type="button"
                disabled={busy}
                onClick={reset}
                className={buttonClass}
              >
                {t("batchNew")}
              </button>
            )}
          </>
        )}
      </div>
    </Panel>
  );
}
