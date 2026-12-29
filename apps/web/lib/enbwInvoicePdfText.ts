export interface EnbwInvoiceCharge {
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
  evseId: string;
  transactionId: string;
  paymentMethod: string;
}

export interface EnbwInvoicePdfData {
  invoiceNumber: string;
  invoiceDate: string;
  billingMonth: string;
  currency: "EUR";
  totalNet: number;
  totalVat: number;
  totalGross: number;
  charges: EnbwInvoiceCharge[];
}

function fail(message: string): never {
  throw new Error(`EnBW-PDF: ${message}`);
}

function parseAmount(value: string): number {
  const cleaned = value.replace(/\s/g, "");
  const normalized = cleaned.includes(",")
    ? cleaned.replace(/\./g, "").replace(",", ".")
    : cleaned;

  const result = Number(normalized);

  if (!Number.isFinite(result) || result < 0) {
    fail("Ungültiger Zahlenwert.");
  }

  return result;
}

function parseDate(value: string): string {
  const match = value.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);

  if (!match) {
    fail("Ungültiges Datum.");
  }

  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  const parsed = new Date(`${iso}T00:00:00Z`);

  if (
    !Number.isFinite(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== iso
  ) {
    fail("Ungültiges Datum.");
  }

  return iso;
}

function parseTime(value: string): number {
  const match = value.match(/^(\d{2}):(\d{2}):(\d{2})$/);

  if (!match) {
    fail("Ungültige Uhrzeit.");
  }

  const h = Number(match[1]);
  const m = Number(match[2]);
  const s = Number(match[3]);

  if (h > 23 || m > 59 || s > 59) {
    fail("Ungültige Uhrzeit.");
  }

  return h * 3600 + m * 60 + s;
}

function parseDuration(value: string): number {
  const match = value.match(/^(\d{2}):(\d{2}):(\d{2})$/);

  if (!match) {
    fail("Ungültige Ladedauer.");
  }

  const h = Number(match[1]);
  const m = Number(match[2]);
  const s = Number(match[3]);

  if (m > 59 || s > 59) {
    fail("Ungültige Ladedauer.");
  }

  return h * 3600 + m * 60 + s;
}

function requiredMatch(
  text: string,
  pattern: RegExp,
  field: string,
): RegExpMatchArray {
  const match = text.match(pattern);

  if (!match) {
    fail(`${field} fehlt oder ist nicht eindeutig.`);
  }

  return match;
}

function cents(value: number): number {
  return Math.round(value * 100);
}

function parseBillingMonth(value: string): string {
  const monthNames: Record<string, string> = {
    januar: "01",
    februar: "02",
    märz: "03",
    april: "04",
    mai: "05",
    juni: "06",
    juli: "07",
    august: "08",
    september: "09",
    oktober: "10",
    november: "11",
    dezember: "12",
  };

  const match = value.trim().match(/^([a-zä]+)\s+(\d{4})$/i);
  if (!match) fail("Abrechnungsmonat ungültig.");

  const month = monthNames[match[1]!.toLowerCase()];
  if (!month) fail("Abrechnungsmonat nicht erkannt.");

  return `${match[2]}-${month}`;
}

export function parseEnbwInvoicePdfText(
  input: string,
): EnbwInvoicePdfData {
  const text = input
    .replace(/\u00a0|\u202f/g, " ")
    .replace(/\r\n?/g, "\n")
    .replace(/\f/g, "\n");

  if (!/EnBW Energie Baden-Württemberg AG/i.test(text)) {
    fail("EnBW-Rechnung nicht erkannt.");
  }

  const linesForInvoice = text.split("\n");
  const invoiceLabelIndex = linesForInvoice.findIndex(
    (line) => line.includes("Rechnungs-Nr."),
  );

  if (invoiceLabelIndex < 0 || !linesForInvoice[invoiceLabelIndex + 1]) {
    fail("Rechnungsnummer fehlt.");
  }

  const invoiceNumberMatch =
    linesForInvoice[invoiceLabelIndex + 1]!.match(
      /([0-9]{3}(?: +[0-9]{3}){3}) *$/,
    );

  if (!invoiceNumberMatch) {
    fail("Rechnungsnummer fehlt oder ist ungültig.");
  }

  const invoiceNumber = invoiceNumberMatch[1]!.replace(/\s/g, "");

  const header = requiredMatch(
    text,
    /Ihre EnBW mobility\+ Rechnung\s+(\d{1,2}\. [A-Za-zÄÖÜäöü]+ \d{4})\s+für Deutschland im ([A-Za-zÄÖÜäöü]+ \d{4})/i,
    "Rechnungsdatum",
  );

  const headerDate = header[1]!.match(
    /^(\d{1,2})\. ([A-Za-zÄÖÜäöü]+) (\d{4})$/,
  );

  if (!headerDate) fail("Rechnungsdatum ungültig.");

  const months: Record<string, string> = {
    januar: "01", februar: "02", märz: "03",
    april: "04", mai: "05", juni: "06",
    juli: "07", august: "08", september: "09",
    oktober: "10", november: "11", dezember: "12",
  };

  const invoiceMonth = months[headerDate[2]!.toLowerCase()];
  if (!invoiceMonth) fail("Rechnungsdatum-Monat ungültig.");

  const invoiceDate = [
    headerDate[3],
    invoiceMonth,
    headerDate[1]!.padStart(2, "0"),
  ].join("-");

  const billingMonth = parseBillingMonth(header[2]!);

  const summary = requiredMatch(
    text,
    /Summe 1\s+([\d.,]+)\s*€\s+([\d.,]+)\s*€\s+([\d.,]+)\s*€/i,
    "Rechnungssumme",
  );

  const totalLine = requiredMatch(
    text,
    /Rechnungsendbetrag\s+([\d.,]+)\s*€/i,
    "Bruttobetrag",
  );

  const totalNet = parseAmount(summary[1]!);
  const totalVat = parseAmount(summary[2]!);
  const totalGross = parseAmount(totalLine[1]!);

  if (
    cents(totalNet) + cents(totalVat) !== cents(totalGross) ||
    cents(parseAmount(summary[3]!)) !== cents(totalGross)
  ) {
    fail("Nettobetrag, Steuer und Bruttobetrag stimmen nicht überein.");
  }

  const lines = text.split("\n");
  const charges: EnbwInvoiceCharge[] = [];

  const detailPattern =
    /^\s*Ladestart:\s*(\d{2}\.\d{2}\.\d{4})\s+(\d{2}:\d{2}:\d{2})\s+Ladepunkt-ID:\s*(\S+)\s*$/;

  for (let i = 0; i < lines.length; i += 1) {
    const detail = lines[i]!.match(detailPattern);
    if (!detail) continue;

    const startDate = parseDate(detail[1]!);
    const startTime = detail[2]!;
    const evseId = detail[3]!;

    const endLine = lines[i + 1]!.match(
      /^\s*Ladeende:\s*(\d{2}\.\d{2}\.\d{4})\s+(\d{2}:\d{2}:\d{2})\s+Transaktions-ID:\s*(\S+)\s*$/,
    );

    const durationLine = lines[i + 2]!.match(
      /^\s*Ladedauer:\s*(\d{2}:\d{2}:\d{2})\s+Ladevorgang über:\s*(.+?)\s*$/,
    );

    if (!endLine || !durationLine) {
      fail("Ladedetails sind unvollständig.");
    }

    const endDate = parseDate(endLine[1]!);
    if (endDate !== startDate) {
      fail("Ladevorgänge über Mitternacht werden noch nicht unterstützt.");
    }

    const endTime = endLine[2]!;
    const durationSeconds = parseDuration(durationLine[1]!);

    if (parseTime(endTime) - parseTime(startTime) !== durationSeconds) {
      fail("Ladedauer stimmt nicht mit Start und Ende überein.");
    }

    const transactionId = endLine[3]!;
    const paymentMethod = durationLine[2]!.trim();

    const detailWindow = lines.slice(i, i + 8).join("\n");
    const exactEnergy = detailWindow.match(
      /Ladekosten für\s+([\d.,]+)\s+kWh zu\s+([\d.,]+)\s*ct\/kWh\s*=\s*(\d+)\s*ct/i,
    );

    if (!exactEnergy) {
      fail("Exakte Energiemenge fehlt.");
    }

    const energyKwh = parseAmount(exactEnergy[1]!);
    const grossCents = Number(exactEnergy[3]);

    if (!Number.isSafeInteger(grossCents)) {
      fail("Detailbetrag ungültig.");
    }

    let rowIndex = -1;
    let row: RegExpMatchArray | null = null;

    for (let j = Math.max(0, i - 8); j < i; j += 1) {
      const candidate = lines[j]!.match(
        /^\s*(\d+)\s+(\d{2}\.\d{2}\.\d{4})\s+(.+?)\s+(DC|AC)\s+Energie\s+([\d.,]+)\s+kWh\s+([\d.,]+)\s*€\s+([\d.,]+)\s*€\s*$/,
      );

      if (candidate && parseDate(candidate[2]!) === startDate) {
        rowIndex = j;
        row = candidate;
      }
    }

    if (rowIndex < 0 || !row) {
      fail("Tabellarische Ladeposition fehlt.");
    }

    const addressLine = row[3]!.trim();
    const postalLine = lines[rowIndex + 1]!.match(
      /^\s*(\d{5})\s+(.+?)\s+Gesamt\b/,
    );

    if (!postalLine) {
      fail("Postleitzahl und Ort fehlen.");
    }

    const netAmount = parseAmount(row[6]!);
    const grossAmount = parseAmount(row[7]!);

    if (cents(grossAmount) !== grossCents) {
      fail("Detailbetrag und tabellarischer Bruttobetrag weichen ab.");
    }

    charges.push({
      lineNumber: Number(row[1]),
      eventDate: startDate,
      stationAddress: addressLine,
      postalCode: postalLine[1]!,
      city: postalLine[2]!.trim(),
      chargerType: row[4]!.toLowerCase() as "ac" | "dc",
      energyKwh,
      netAmount,
      grossAmount,
      startTime: `${startDate}T${startTime}+01:00`,
      endTime: `${endDate}T${endTime}+01:00`,
      durationSeconds,
      evseId,
      transactionId,
      paymentMethod,
    });
  }

  const detailCount = (text.match(/^\s*Ladestart:/gm) ?? []).length;
  if (detailCount !== charges.length) {
    fail("Nicht alle Ladepositionen konnten gelesen werden.");
  }

  const listedCount = (
    text.match(/^\s*\d+\s+\d{2}\.\d{2}\.\d{4}\s+.+?\s+(?:DC|AC)\s+Energie\s+[\d.,]+\s+kWh/gim) ?? []
  ).length;

  if (listedCount !== charges.length) {
    fail("Anzahl der tabellarischen Positionen stimmt nicht.");
  }

  if (charges.length === 0 && totalGross !== 0) {
    fail("Kostenrechnung ohne erkannte Ladeposition.");
  }

  const chargesGross = charges.reduce(
    (sum, charge) => sum + charge.grossAmount,
    0,
  );

  if (Math.abs(chargesGross - totalGross) > 0.01) {
    fail("Ladepositionen stimmen nicht mit dem Rechnungsbetrag überein.");
  }

  return {
    invoiceNumber,
    invoiceDate,
    billingMonth,
    currency: "EUR",
    totalNet,
    totalVat,
    totalGross,
    charges,
  };
}
