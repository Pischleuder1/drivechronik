import type {
  EnbwInvoiceCharge,
} from "./enbwInvoicePdfText";

export interface EnbwChargeCandidate {
  id: number;
  startTime: Date;
  endTime: Date | null;
  chargerType: string | null;
  address: string | null;
  placeName: string | null;
  energyUsedKwh: number | null;
}

export interface EnbwCandidateAssessment {
  candidateId: number;
  startDifferenceSeconds: number | null;
  endDifferenceSeconds: number | null;
  energyDifferenceKwh: number | null;
  eligible: boolean;
}

export type EnbwMatchStatus =
  | "matched"
  | "ambiguous"
  | "unmatched";

export interface EnbwMatchResult {
  status: EnbwMatchStatus;
  chargeSessionId: number | null;
  candidates: EnbwCandidateAssessment[];
}

const MAX_TIME_DIFFERENCE_SECONDS = 5 * 60;

function normalize(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function cityMatches(
  city: string,
  candidate: EnbwChargeCandidate,
): boolean {
  const wanted = normalize(city);
  if (!wanted) return false;

  const labels = [
    candidate.address,
    candidate.placeName,
  ]
    .map(normalize)
    .filter(Boolean);

  return labels.some((label) =>
    (` ${label} `).includes(` ${wanted} `),
  );
}

function validDate(value: Date | null): value is Date {
  return value instanceof Date &&
    Number.isFinite(value.getTime());
}

export function matchEnbwInvoiceCharge(
  invoice: EnbwInvoiceCharge,
  candidates: readonly EnbwChargeCandidate[],
): EnbwMatchResult {
  const start = new Date(invoice.startTime);
  const end = new Date(invoice.endTime);

  if (
    !validDate(start) ||
    !validDate(end) ||
    end <= start ||
    !Number.isSafeInteger(invoice.lineNumber) ||
    invoice.lineNumber <= 0
  ) {
    return {
      status: "unmatched",
      chargeSessionId: null,
      candidates: [],
    };
  }

  const assessments = candidates.map((candidate) => {
    const candidateHasValidTimes =
      validDate(candidate.startTime) &&
      candidate.endTime !== null &&
      validDate(candidate.endTime) &&
      candidate.endTime > candidate.startTime;

    const startDifferenceSeconds =
      candidateHasValidTimes
        ? Math.round(
            (candidate.startTime.getTime() - start.getTime()) /
              1000,
          )
        : null;

    const endDifferenceSeconds =
      candidateHasValidTimes
        ? Math.round(
            (candidate.endTime!.getTime() - end.getTime()) /
              1000,
          )
        : null;

    const sameType =
      normalize(candidate.chargerType) ===
      normalize(invoice.chargerType);

    const sameCity = cityMatches(invoice.city, candidate);

    const withinTimeWindow =
      startDifferenceSeconds !== null &&
      endDifferenceSeconds !== null &&
      Math.abs(startDifferenceSeconds) <=
        MAX_TIME_DIFFERENCE_SECONDS &&
      Math.abs(endDifferenceSeconds) <=
        MAX_TIME_DIFFERENCE_SECONDS;

    const energyDifferenceKwh =
      candidate.energyUsedKwh !== null &&
      Number.isFinite(candidate.energyUsedKwh)
        ? Number(
            (
              candidate.energyUsedKwh -
              invoice.energyKwh
            ).toFixed(3),
          )
        : null;

    return {
      candidateId: candidate.id,
      startDifferenceSeconds,
      endDifferenceSeconds,
      energyDifferenceKwh,
      eligible: sameType && sameCity && withinTimeWindow,
    };
  });

  const eligible = assessments.filter(
    (assessment) => assessment.eligible,
  );

  if (eligible.length === 1) {
    return {
      status: "matched",
      chargeSessionId: eligible[0]!.candidateId,
      candidates: assessments,
    };
  }

  if (eligible.length > 1) {
    return {
      status: "ambiguous",
      chargeSessionId: null,
      candidates: assessments,
    };
  }

  return {
    status: "unmatched",
    chargeSessionId: null,
    candidates: assessments,
  };
}
