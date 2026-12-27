import type {
  TeslaInvoicePdfData,
} from "./teslaInvoicePdfText";

export type InvoiceMatchInput = Pick<
  TeslaInvoicePdfData,
  "vin" | "eventDate" | "stationName" | "energyKwh"
>;

export interface TeslaInvoiceCandidate {
  id: number;
  vin: string | null;

  startTime: Date;
  endTime: Date | null;

  chargerType: string | null;
  chargerBrand?: string | null;

  address: string | null;
  placeName: string | null;

  energyUsedKwh: number | null;
  energyAddedKwh: number | null;
}

export type InvoiceMatchReason =
  | "wrong_vehicle"
  | "wrong_date"
  | "unfinished"
  | "not_supercharger"
  | "unsupported_station"
  | "station_mismatch"
  | "energy_missing"
  | "battery_energy_only"
  | "energy_exceeds"
  | "full_energy"
  | "partial_energy";

export interface CandidateAssessment {
  candidateId: number;
  reason: InvoiceMatchReason;
  referenceEnergyKwh: number | null;
  billedEnergyKwh: number;
  differenceKwh: number | null;
}

export type InvoiceMatchStatus =
  | "matched"
  | "partial_billing"
  | "ambiguous"
  | "review_required"
  | "unmatched";

export interface TeslaInvoiceMatchResult {
  status: InvoiceMatchStatus;
  chargeSessionId: number | null;
  automaticMatch: boolean;
  candidates: CandidateAssessment[];
}

function normalize(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function normalizedVin(
  value: string | null | undefined,
): string {
  return (value ?? "").trim().toUpperCase();
}

function positive(value: number | null): value is number {
  return (
    value !== null &&
    Number.isFinite(value) &&
    value > 0
  );
}

const germanDateFormatter = new Intl.DateTimeFormat(
  "en-CA",
  {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  },
);

function localDate(date: Date): string | null {
  if (!Number.isFinite(date.getTime())) {
    return null;
  }

  const parts = germanDateFormatter.formatToParts(date);

  const get = (type: string): string =>
    parts.find((part) => part.type === type)?.value ?? "";

  return [
    get("year"),
    get("month"),
    get("day"),
  ].join("-");
}

export function isTeslaSupercharger(
  candidate: Pick<
    TeslaInvoiceCandidate,
    "chargerType" | "chargerBrand" | "placeName" | "address"
  >,
): boolean {
  if (normalize(candidate.chargerType) !== "dc") {
    return false;
  }

  const brand = normalize(candidate.chargerBrand);

  if (brand) {
    // Ein ausdrücklich anderer Hersteller
    // darf nicht als Tesla Supercharger gelten.
    return (
      brand === "tesla" ||
      brand === "tesla supercharger"
    );
  }

  // Kompatibilität mit bisherigen DriveChronik-Daten,
  // die den Hersteller noch nicht separat speichern.
  const labels = normalize(
    [candidate.placeName, candidate.address]
      .filter(Boolean)
      .join(" "),
  );

  return /(?:^| )supercharger(?: |$)/.test(labels);
}

function germanStationCity(
  stationName: string,
): string | null {
  const match = stationName.match(
    /^(.*),\s*(Germany|Deutschland)\s*$/i,
  );

  if (!match) {
    return null;
  }

  const city = normalize(match[1]);

  return city.length >= 3 ? city : null;
}

function locationMatches(
  city: string,
  candidate: TeslaInvoiceCandidate,
): boolean {
  return [
    candidate.placeName,
    candidate.address,
  ].some((value) => {
    const label = normalize(value);

    return ` ${label} `.includes(` ${city} `);
  });
}

export function assessTeslaInvoiceCandidate(
  invoice: InvoiceMatchInput,
  candidate: TeslaInvoiceCandidate,
): CandidateAssessment {
  const result = (
    reason: InvoiceMatchReason,
    referenceEnergyKwh: number | null = null,
  ): CandidateAssessment => ({
    candidateId: candidate.id,
    reason,
    referenceEnergyKwh,
    billedEnergyKwh: invoice.energyKwh,
    differenceKwh:
      referenceEnergyKwh === null
        ? null
        : referenceEnergyKwh - invoice.energyKwh,
  });

  if (
    !normalizedVin(candidate.vin) ||
    normalizedVin(candidate.vin) !== normalizedVin(invoice.vin)
  ) {
    return result("wrong_vehicle");
  }

  if (
    !candidate.endTime ||
    !Number.isFinite(candidate.endTime.getTime()) ||
    !Number.isFinite(candidate.startTime.getTime()) ||
    candidate.endTime <= candidate.startTime
  ) {
    return result("unfinished");
  }

  const startDate = localDate(candidate.startTime);
  const endDate = localDate(candidate.endTime);

  if (
    invoice.eventDate !== startDate &&
    invoice.eventDate !== endDate
  ) {
    return result("wrong_date");
  }

  if (!isTeslaSupercharger(candidate)) {
    return result("not_supercharger");
  }

  const city = germanStationCity(invoice.stationName);

  if (!city) {
    return result("unsupported_station");
  }

  if (!locationMatches(city, candidate)) {
    return result("station_mismatch");
  }

  // Abgerechnete Energie soll bevorzugt mit der
  // Energie am Lader verglichen werden.
  // Akku-Energie ist wegen Ladeverlusten nicht identisch.
  if (!positive(candidate.energyUsedKwh)) {
    if (positive(candidate.energyAddedKwh)) {
      return result(
        "battery_energy_only",
        candidate.energyAddedKwh,
      );
    }

    return result("energy_missing");
  }

  const reference = candidate.energyUsedKwh;

  // Konservativer Abgleich mit absoluten und
  // relativen Toleranzen für Messwertabweichungen.
  const tolerance = Math.max(
    0.5,
    invoice.energyKwh * 0.05,
  );

  const difference = reference - invoice.energyKwh;

  if (Math.abs(difference) <= tolerance) {
    return result("full_energy", reference);
  }

  if (difference > tolerance) {
    // Beispielsweise Freikilometer oder Ladeguthaben.
    // Nur ein Zuordnungsvorschlag, keine automatische
    // Übernahme ohne Bestätigung.
    return result("partial_energy", reference);
  }

  return result("energy_exceeds", reference);
}

export function findTeslaInvoiceMatch(
  invoice: InvoiceMatchInput,
  candidates: TeslaInvoiceCandidate[],
): TeslaInvoiceMatchResult {
  if (
    !Number.isFinite(invoice.energyKwh) ||
    invoice.energyKwh <= 0
  ) {
    return {
      status: "unmatched",
      chargeSessionId: null,
      automaticMatch: false,
      candidates: [],
    };
  }

  const assessments = candidates.map(
    (candidate) =>
      assessTeslaInvoiceCandidate(invoice, candidate),
  );

  const plausible = assessments.filter(
    (assessment) =>
      [
        "full_energy",
        "partial_energy",
        "battery_energy_only",
        "energy_missing",
      ].includes(assessment.reason),
  );

  // Ohne Ladeuhrzeit keine willkürliche Auswahl
  // zwischen mehreren plausiblen Ladevorgängen.
  if (plausible.length > 1) {
    return {
      status: "ambiguous",
      chargeSessionId: null,
      automaticMatch: false,
      candidates: assessments,
    };
  }

  const match = plausible[0];

  if (match?.reason === "full_energy") {
    return {
      status: "matched",
      chargeSessionId: match.candidateId,
      automaticMatch: true,
      candidates: assessments,
    };
  }

  if (match?.reason === "partial_energy") {
    return {
      status: "partial_billing",
      chargeSessionId: match.candidateId,
      automaticMatch: false,
      candidates: assessments,
    };
  }

  if (
    match ||
    assessments.some(
      (assessment) =>
        assessment.reason === "energy_exceeds" ||
        assessment.reason === "unsupported_station",
    )
  ) {
    return {
      status: "review_required",
      chargeSessionId: null,
      automaticMatch: false,
      candidates: assessments,
    };
  }

  return {
    status: "unmatched",
    chargeSessionId: null,
    automaticMatch: false,
    candidates: assessments,
  };
}
