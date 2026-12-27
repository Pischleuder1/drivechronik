export interface TeslaInvoicePdfData {
  invoiceNumber: string;
  invoiceDate: string;
  eventDate: string;
  vin: string;

  stationName: string;
  stationSerial: string | null;
  stallNumber: number | null;
  stationPowerKw: number | null;

  energyKwh: number;
  unitPriceNet: number;
  unitPriceGross: number;

  currency: "EUR";
  vatPercent: number;
  totalNet: number;
  totalVat: number;
  totalGross: number;
}

const DECIMAL = String.raw`\d+(?:[.,]\d+)?`;
const MONEY = String.raw`\d+[.,]\d{2}`;
const DATE = String.raw`\d{4}/\d{2}/\d{2}`;

function fail(message: string): never {
  throw new Error(`Tesla-PDF: ${message}`);
}

function decimal(text: string): number {
  if (!/^\d+(?:[.,]\d+)?$/.test(text)) {
    fail("Ungültige Zahl.");
  }

  const value = Number(text.replace(",", "."));

  if (!Number.isFinite(value) || value < 0) {
    fail("Ungültiger Zahlenwert.");
  }

  return value;
}

function calendarDate(text: string): string {
  const iso = text.replace(/\//g, "-");

  const date = new Date(`${iso}T00:00:00Z`);

  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== iso
  ) {
    fail("Ungültiges Rechnungs- oder Ladedatum.");
  }

  // Rechnungs-PDFs enthalten keine Ladeuhrzeit.
  // Deshalb nur das Kalenderdatum zurückgeben.
  return iso;
}

function requiredMatch(
  lines: string[],
  pattern: RegExp,
  field: string,
): RegExpMatchArray {
  const matches = lines.flatMap((line) => {
    const match = line.match(pattern);
    return match ? [match] : [];
  });

  if (matches.length !== 1) {
    fail(`${field} fehlt oder ist nicht eindeutig.`);
  }

  return matches[0]!;
}

function cents(value: number): number {
  return Math.round(value * 100);
}

export function parseTeslaInvoicePdfText(
  input: string,
): TeslaInvoicePdfData {
  if (!input.trim()) {
    fail("Rechnung enthält keinen lesbaren Text.");
  }

  const lines = input
    .replace(/\u00a0|\u202f/g, " ")
    .replace(/\r\n?/g, "\n")
    .replace(/\f/g, "\n")
    .split("\n");

  if (!lines.some(
    (line) => line.trim() === "Tesla Germany GmbH",
  )) {
    fail("Unterstütztes Tesla-Rechnungslayout nicht erkannt.");
  }

  const invoiceNumber = requiredMatch(
    lines,
    /Rechnungsnummer\s+([A-Z0-9-]+)\s*$/i,
    "Rechnungsnummer",
  )[1]!;

  const invoiceDate = calendarDate(
    requiredMatch(
      lines,
      new RegExp(
        `Rechnungsdatum\\s+(${DATE})\\s*$`,
        "i",
      ),
      "Rechnungsdatum",
    )[1]!,
  );

  const vin = requiredMatch(
    lines,
    /Fahrzeugidentifikationsnummer:\s*([A-HJ-NPR-Z0-9]{17})\s*$/i,
    "Fahrzeugidentifikationsnummer",
  )[1]!.toUpperCase();

  const stationHeaders = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => /\bLadestation\s*$/.test(line));

  if (stationHeaders.length !== 1) {
    fail("Ladestation nicht eindeutig erkannt.");
  }

  const stationHeader = stationHeaders[0]!;

  const stationLine = lines[
    stationHeader.index + 1
  ] ?? "";

  // Linke Spalte enthält Kundendaten.
  // Nur die rechte Spalte übernehmen.
  const columns = stationLine.trim().split(/\s{2,}/);

  if (columns.length < 2) {
    fail("Stationsspalte nicht eindeutig erkannt.");
  }

  const stationName = columns[columns.length - 1]!.trim();

  if (!stationName || stationName.length > 200) {
    fail("Ungültiger Stationsname.");
  }

  const stationDetails = lines
    .join("\n")
    .match(
      /S\/N:\s*([^\s]+)\s*-\s*(\d+)\s*\/\s*(\d+(?:[.,]\d+)?)\s*kW\s*DC/i,
    );

  const eventLines = lines.filter(
    (line) => /^\s*\d{4}\/\d{2}\/\d{2}\s+/.test(line),
  );

  // T01 unterstützt das vorliegende Format mit genau
  // einer Stromgebühr. Zusätzliche Rechnungspositionen
  // werden nicht stillschweigend ignoriert.
  if (eventLines.length !== 1) {
    fail("Mehrere oder fehlende Rechnungspositionen.");
  }

  const eventPattern = new RegExp(
    `^\\s*(${DATE})\\s+Stromgebühr\\s+` +
    `(${DECIMAL})\\s*\\/\\s*kWh\\s+` +
    `(${DECIMAL})\\s+kWh\\s+` +
    `(${DECIMAL})\\s+(${MONEY})\\s*$`,
    "i",
  );

  const event = eventLines[0]!.match(eventPattern);

  if (!event) {
    fail("Stromgebühr konnte nicht sicher gelesen werden.");
  }

  const eventDate = calendarDate(event[1]!);
  const unitPriceNet = decimal(event[2]!);
  const energyKwh = decimal(event[3]!);
  const vatPercent = decimal(event[4]!);
  const lineNet = decimal(event[5]!);

  if (energyKwh <= 0 || vatPercent > 100) {
    fail("Ungültige Energie- oder Steuerangabe.");
  }

  const totalNet = decimal(
    requiredMatch(
      lines,
      new RegExp(`^\\s*Teilsumme\\s+(${MONEY})\\s*$`, "i"),
      "Nettobetrag",
    )[1]!,
  );

  const totalVat = decimal(
    requiredMatch(
      lines,
      new RegExp(
        `^\\s*Gesamtsumme Steuern\\s+(${MONEY})\\s*$`,
        "i",
      ),
      "Steuerbetrag",
    )[1]!,
  );

  const total = requiredMatch(
    lines,
    new RegExp(
      `^\\s*Gesamtbetrag\\s+\\(([A-Z]{3})\\)\\s+(${MONEY})\\s*$`,
      "i",
    ),
    "Gesamtbetrag",
  );

  if (total[1]!.toUpperCase() !== "EUR") {
    fail("Währung wird noch nicht unterstützt.");
  }

  const totalGross = decimal(total[2]!);

  if (cents(lineNet) !== cents(totalNet)) {
    fail("Rechnungsposition und Nettobetrag weichen ab.");
  }

  if (
    cents(totalNet) + cents(totalVat) !==
    cents(totalGross)
  ) {
    fail("Rechnungssummen sind nicht konsistent.");
  }

  // Tesla kann den Zeilenbetrag um Bruchteile
  // eines Cents abweichend ausweisen.
  if (
    Math.abs(unitPriceNet * energyKwh - lineNet) >
    0.011
  ) {
    fail("Energiemenge und Ladepreis sind nicht konsistent.");
  }

  if (
    Math.abs(totalNet * vatPercent / 100 - totalVat) >
    0.011
  ) {
    fail("Steuerbetrag ist nicht konsistent.");
  }

  return {
    invoiceNumber,
    invoiceDate,
    eventDate,
    vin,

    stationName,
    stationSerial: stationDetails?.[1] ?? null,
    stallNumber: stationDetails
      ? decimal(stationDetails[2]!)
      : null,
    stationPowerKw: stationDetails
      ? decimal(stationDetails[3]!)
      : null,

    energyKwh,
    unitPriceNet,
    unitPriceGross: unitPriceNet * (1 + vatPercent / 100),

    currency: "EUR",
    vatPercent,
    totalNet,
    totalVat,
    totalGross,
  };
}
