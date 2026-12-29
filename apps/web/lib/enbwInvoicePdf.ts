import { execFile } from "node:child_process";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  parseEnbwInvoicePdfText,
  type EnbwInvoicePdfData,
} from "./enbwInvoicePdfText";

const execFileAsync = promisify(execFile);

export const MAX_ENBW_INVOICE_PDF_BYTES =
  5 * 1024 * 1024;

const MAX_EXTRACTED_TEXT_BYTES = 1024 * 1024;
const MAX_PDF_PAGES = 10;
const PROCESS_TIMEOUT_MS = 10_000;

export async function extractEnbwInvoicePdfText(
  input: Uint8Array,
): Promise<string> {
  if (
    input.byteLength < 5 ||
    input.byteLength > MAX_ENBW_INVOICE_PDF_BYTES
  ) {
    throw new Error(
      "EnBW-PDF: Ungültige Dateigröße (maximal 5 MB).",
    );
  }

  const bytes = Buffer.from(input);

  if (bytes.subarray(0, 5).toString("ascii") !== "%PDF-") {
    throw new Error(
      "EnBW-PDF: Die Datei ist kein PDF-Dokument.",
    );
  }

  const directory = await mkdtemp(
    join(tmpdir(), "drivechronik-enbw-invoice-"),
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
        "EnBW-PDF: Dokument konnte nicht geöffnet werden.",
      );
    }

    const pageMatch = info.match(/^Pages:\s+(\d+)\s*$/m);
    const pages = Number(pageMatch?.[1]);

    if (
      !pageMatch ||
      !Number.isSafeInteger(pages) ||
      pages < 1 ||
      pages > MAX_PDF_PAGES
    ) {
      throw new Error(
        `EnBW-PDF: Unterstützt werden 1 bis ${MAX_PDF_PAGES} Seiten.`,
      );
    }

    if (!/^Encrypted:\s+no\s*$/m.test(info)) {
      throw new Error(
        "EnBW-PDF: Verschlüsselte Dokumente werden nicht unterstützt.",
      );
    }

    let text: string;
    try {
      const result = await execFileAsync(
        "pdftotext",
        ["-layout", "-enc", "UTF-8", file, "-"],
        options,
      );
      text = result.stdout;
    } catch {
      throw new Error(
        "EnBW-PDF: Textextraktion fehlgeschlagen.",
      );
    }

    if (!text.trim()) {
      throw new Error(
        "EnBW-PDF: Keine lesbare Textebene vorhanden.",
      );
    }

    if (
      Buffer.byteLength(text, "utf8") >
      MAX_EXTRACTED_TEXT_BYTES
    ) {
      throw new Error(
        "EnBW-PDF: Extrahierter Text ist zu groß.",
      );
    }

    return text;
  } finally {
    await rm(directory, {
      recursive: true,
      force: true,
    });
  }
}

export async function parseEnbwInvoicePdf(
  input: Uint8Array,
): Promise<EnbwInvoicePdfData> {
  const text = await extractEnbwInvoicePdfText(input);
  return parseEnbwInvoicePdfText(text);
}
