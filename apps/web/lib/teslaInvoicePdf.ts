import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  parseTeslaInvoicePdfText,
  type TeslaInvoicePdfData,
} from "./teslaInvoicePdfText";

const execFileAsync = promisify(execFile);

export const MAX_TESLA_INVOICE_PDF_BYTES =
  5 * 1024 * 1024;

const MAX_EXTRACTED_TEXT_BYTES = 512 * 1024;
const PROCESS_TIMEOUT_MS = 10_000;

export async function extractTeslaInvoicePdfText(
  input: Uint8Array,
): Promise<string> {
  if (
    input.byteLength < 5 ||
    input.byteLength > MAX_TESLA_INVOICE_PDF_BYTES
  ) {
    throw new Error(
      "Tesla-PDF: Ungültige Dateigröße (maximal 5 MB).",
    );
  }

  const bytes = Buffer.from(input);

  if (bytes.subarray(0, 5).toString("ascii") !== "%PDF-") {
    throw new Error(
      "Tesla-PDF: Die Datei ist kein PDF-Dokument.",
    );
  }

  // Isoliertes temporäres Verzeichnis.
  // Kein vom Benutzer gelieferter Dateiname.
  const directory = await mkdtemp(
    join(tmpdir(), "drivechronik-tesla-invoice-"),
  );

  const file = join(directory, "invoice.pdf");

  try {
    await writeFile(file, bytes, {
      mode: 0o600,
      flag: "wx",
    });

    const options = {
      encoding: "utf8" as const,
      timeout: PROCESS_TIMEOUT_MS,
      maxBuffer: MAX_EXTRACTED_TEXT_BYTES,
      env: {
        ...process.env,
        LC_ALL: "C",
      },
    };

    let info: string;

    try {
      const result = await execFileAsync(
        "pdfinfo",
        [file],
        options,
      );

      info = result.stdout;
    } catch {
      throw new Error(
        "Tesla-PDF: Dokument konnte nicht geöffnet werden.",
      );
    }

    // T02 unterstützt einseitige Tesla-Rechnungen.
    // Mehrseitige Dokumente nicht unvollständig importieren.
    if (!/^Pages:\s+1\s*$/m.test(info)) {
      throw new Error(
        "Tesla-PDF: Nur einseitige Rechnungen werden unterstützt.",
      );
    }

    if (!/^Encrypted:\s+no\s*$/m.test(info)) {
      throw new Error(
        "Tesla-PDF: Verschlüsselte Dokumente werden nicht unterstützt.",
      );
    }

    let text: string;

    try {
      const result = await execFileAsync(
        "pdftotext",
        [
          "-layout",
          "-enc", "UTF-8",
          file,
          "-",
        ],
        options,
      );

      text = result.stdout;

    } catch {
      throw new Error(
        "Tesla-PDF: Textextraktion fehlgeschlagen.",
      );
    }

    if (!text.trim()) {
      throw new Error(
        "Tesla-PDF: Keine lesbare Textebene vorhanden.",
      );
    }

    if (
      Buffer.byteLength(text, "utf8") >
      MAX_EXTRACTED_TEXT_BYTES
    ) {
      throw new Error(
        "Tesla-PDF: Extrahierter Text ist zu groß.",
      );
    }

    return text;

  } finally {
    // Temporäre Originaldatei auch bei Fehlern entfernen.
    await rm(directory, {
      recursive: true,
      force: true,
    });
  }
}

export async function parseTeslaInvoicePdf(
  input: Uint8Array,
): Promise<TeslaInvoicePdfData> {
  const text = await extractTeslaInvoicePdfText(input);

  return parseTeslaInvoicePdfText(text);
}
