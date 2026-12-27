export interface HistoricalDriveSample {
  distanceKm: number;
  avgConsumptionWhKm: number;
  avgSpeedKmh: number | null;
  tempC: number | null;
  energyIsEstimated: boolean;
  ascentM?: number | null;
  descentM?: number | null;
}

export interface HistoricalConsumptionInput {
  distanceKm: number;
  avgSpeedKmh: number;
  tempC: number;
}

export interface HistoricalConsumptionResult {
  source: "comparable" | "extended";
  baseWhPerKm: number;
  sampleCount: number;
  candidateCount: number;
  excludedOutlierCount: number;
  observedMinWhPerKm: number;
  observedMaxWhPerKm: number;
  totalDistanceKm: number;
  referenceSpeedKmh: number;
  referenceTemperatureC: number;
  estimatedSampleCount: number;
  elevationSampleCount: number;
  historicalAscentMPerKm: number | null;
  historicalDescentMPerKm: number | null;
  confidence: "limited" | "medium" | "high";
}

function isValid(
  sample: HistoricalDriveSample,
): boolean {
  return (
    Number.isFinite(sample.distanceKm) &&
    sample.distanceKm >= 2 &&
    Number.isFinite(sample.avgConsumptionWhKm) &&
    sample.avgConsumptionWhKm > 0 &&
    sample.avgSpeedKmh != null &&
    Number.isFinite(sample.avgSpeedKmh) &&
    sample.avgSpeedKmh > 0 &&
    sample.tempC != null &&
    Number.isFinite(sample.tempC)
  );
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);

  return sorted.length % 2 === 0
    ? (sorted[middle - 1]! + sorted[middle]!) / 2
    : sorted[middle]!;
}

function excludeExtremeOutliers(
  samples: HistoricalDriveSample[],
): HistoricalDriveSample[] {
  // Bei kleiner Datenbasis keine realen Fahrten verwerfen.
  if (samples.length < 8) {
    return samples;
  }

  const values = samples.map(
    sample => sample.avgConsumptionWhKm,
  );

  const center = median(values);

  const mad = median(
    values.map(value => Math.abs(value - center)),
  );

  // Bewusst konservativ:
  // Normale Winter- und Autobahnverbräuche bleiben erhalten.
  const tolerance = Math.max(
    center * 0.4,
    3.5 * 1.4826 * mad,
  );

  const retained = samples.filter(sample =>
    Math.abs(
      sample.avgConsumptionWhKm - center,
    ) <= tolerance,
  );

  // Keine starke Bereinigung einer möglicherweise
  // heterogenen, aber realistischen Datenbasis.
  if (
    retained.length < 3 ||
    retained.length < samples.length * 0.75
  ) {
    return samples;
  }

  return retained;
}

function summarize(
  samples: HistoricalDriveSample[],
  source: HistoricalConsumptionResult["source"],
  routeDistanceKm: number,
): HistoricalConsumptionResult | null {
  const candidateCount = samples.length;

  samples = excludeExtremeOutliers(samples);

  const excludedOutlierCount =
    candidateCount - samples.length;

  const totalDistanceKm = samples.reduce(
    (sum, sample) => sum + sample.distanceKm,
    0,
  );

  const minimumDistanceKm = Math.max(
    10,
    routeDistanceKm,
  );

  if (
    samples.length < 3 ||
    totalDistanceKm < minimumDistanceKm
  ) {
    return null;
  }

  function weightedMean(
    getter: (sample: HistoricalDriveSample) => number,
  ): number {
    return samples.reduce(
      (sum, sample) =>
        sum + getter(sample) * sample.distanceKm,
      0,
    ) / totalDistanceKm;
  }

  const estimatedSampleCount = samples.filter(
    sample => sample.energyIsEstimated,
  ).length;

  const elevationSamples = samples.filter(sample =>
    sample.ascentM != null &&
    sample.descentM != null &&
    Number.isFinite(sample.ascentM) &&
    Number.isFinite(sample.descentM) &&
    sample.ascentM >= 0 &&
    sample.descentM >= 0
  );

  const elevationDistanceKm = elevationSamples.reduce(
    (sum, sample) => sum + sample.distanceKm,
    0,
  );

  const hasReliableElevation =
    elevationSamples.length >= 3 &&
    elevationDistanceKm >= totalDistanceKm * 0.75;

  const historicalAscentMPerKm = hasReliableElevation
    ? elevationSamples.reduce(
        (sum, sample) => sum + sample.ascentM!,
        0,
      ) / elevationDistanceKm
    : null;

  const historicalDescentMPerKm = hasReliableElevation
    ? elevationSamples.reduce(
        (sum, sample) => sum + sample.descentM!,
        0,
      ) / elevationDistanceKm
    : null;

  const confidence =
    source === "extended"
      ? "limited"
      : samples.length >= 20 &&
        estimatedSampleCount <= samples.length / 2
        ? "high"
        : samples.length >= 8
          ? "medium"
          : "limited";

  return {
    source,
    baseWhPerKm: weightedMean(
      sample => sample.avgConsumptionWhKm,
    ),
    sampleCount: samples.length,
    candidateCount,
    excludedOutlierCount,
    observedMinWhPerKm: Math.min(
      ...samples.map(sample => sample.avgConsumptionWhKm),
    ),
    observedMaxWhPerKm: Math.max(
      ...samples.map(sample => sample.avgConsumptionWhKm),
    ),
    totalDistanceKm,
    referenceSpeedKmh: weightedMean(
      sample => sample.avgSpeedKmh!,
    ),
    referenceTemperatureC: weightedMean(
      sample => sample.tempC!,
    ),
    estimatedSampleCount,
    elevationSampleCount: elevationSamples.length,
    historicalAscentMPerKm,
    historicalDescentMPerKm,
    confidence,
  };
}

export function estimateHistoricalConsumption(
  input: HistoricalConsumptionInput,
  history: readonly HistoricalDriveSample[],
): HistoricalConsumptionResult | null {
  if (
    !Number.isFinite(input.distanceKm) ||
    input.distanceKm < 2 ||
    !Number.isFinite(input.avgSpeedKmh) ||
    input.avgSpeedKmh <= 0 ||
    !Number.isFinite(input.tempC)
  ) {
    return null;
  }

  const valid = history.filter(isValid);

  const comparable = valid.filter(sample =>
    sample.distanceKm >= input.distanceKm * 0.5 &&
    sample.distanceKm <= input.distanceKm * 2 &&
    Math.abs(
      sample.avgSpeedKmh! - input.avgSpeedKmh,
    ) <= 15 &&
    Math.abs(sample.tempC! - input.tempC) <= 5,
  );

  const exactResult = summarize(
    comparable,
    "comparable",
    input.distanceKm,
  );

  if (exactResult) {
    return exactResult;
  }

  const extended = valid.filter(sample =>
    sample.distanceKm >= input.distanceKm / 3 &&
    sample.distanceKm <= input.distanceKm * 3 &&
    Math.abs(
      sample.avgSpeedKmh! - input.avgSpeedKmh,
    ) <= 20 &&
    Math.abs(sample.tempC! - input.tempC) <= 8,
  );

  return summarize(
    extended,
    "extended",
    input.distanceKm,
  );
}
