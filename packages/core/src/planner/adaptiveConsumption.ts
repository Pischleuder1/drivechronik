import {
  predictConsumption,
  GRAVITY_WH_PER_M,
  DESCENT_REGEN_FRACTION,
  type PredictConsumptionInput,
  type ConsumptionPrediction,
} from "./consumption.js";

import {
  estimateHistoricalConsumption,
  type HistoricalDriveSample,
  type HistoricalConsumptionResult,
} from "./historicalConsumption.js";

import {
  predictWeightedFallback,
} from "./weightedFallback.js";

export interface AdaptiveConsumptionInput
  extends PredictConsumptionInput {
  history: readonly HistoricalDriveSample[];
  elevationAvailable: boolean;
}

export type ElevationAdjustmentMode =
  | "relative"
  | "conservative"
  | "unavailable"
  | "legacy";

export interface AdaptiveConsumptionPrediction
  extends ConsumptionPrediction {
  historical: HistoricalConsumptionResult | null;
  fallbackModel: "weighted-physics" | "legacy" | null;
  baseWhPerKm: number;
  elevationMode: ElevationAdjustmentMode;
  historicalElevationAdjustmentKwh: number;
}

export function predictAdaptiveConsumption(
  input: AdaptiveConsumptionInput,
): AdaptiveConsumptionPrediction {
  const historical = estimateHistoricalConsumption(
    input,
    input.history,
  );

  if (!historical) {
    const weighted = predictWeightedFallback(
      input,
      input.history,
      input.elevationAvailable,
    );

    if (weighted) {
      return {
        ...weighted,
        historical: null,
        fallbackModel: "weighted-physics",
        baseWhPerKm:
          weighted.breakdown.baseKwh *
          1000 / input.distanceKm,
        elevationMode: input.elevationAvailable
          ? "conservative"
          : "unavailable",
        historicalElevationAdjustmentKwh: 0,
      };
    }

    const fallback = predictConsumption({
      ...input,
      ascentM: input.elevationAvailable
        ? input.ascentM
        : 0,
      descentM: input.elevationAvailable
        ? input.descentM
        : 0,
    });

    return {
      ...fallback,
      historical: null,
      fallbackModel: "legacy",
      baseWhPerKm: input.baseWhPerKm,
      elevationMode: input.elevationAvailable
        ? "legacy"
        : "unavailable",
      historicalElevationAdjustmentKwh: 0,
    };
  }

  const baseKwh =
    historical.baseWhPerKm *
    input.distanceKm / 1000;

  let ascentKwh = 0;
  let descentCreditKwh = 0;
  let historicalElevationAdjustmentKwh = 0;

  let elevationMode: ElevationAdjustmentMode =
    "unavailable";

  if (input.elevationAvailable) {
    ascentKwh =
      Math.max(0, input.ascentM) *
      GRAVITY_WH_PER_M / 1000;

    descentCreditKwh =
      -Math.max(0, input.descentM) *
      GRAVITY_WH_PER_M *
      DESCENT_REGEN_FRACTION / 1000;

    const historicalAscent =
      historical.historicalAscentMPerKm;

    const historicalDescent =
      historical.historicalDescentMPerKm;

    if (
      historicalAscent != null &&
      historicalDescent != null
    ) {
      const expectedHistoricalTerrainKwh =
        (
          historicalAscent -
          historicalDescent *
          DESCENT_REGEN_FRACTION
        ) *
        input.distanceKm *
        GRAVITY_WH_PER_M / 1000;

      historicalElevationAdjustmentKwh =
        -expectedHistoricalTerrainKwh;

      // Verrechnet die historischen Höhenmeter,
      // die bereits im Basisverbrauch enthalten sind.
      elevationMode = "relative";
    } else {
      // Ohne historische Höhenwerte bleibt ein positiver
      // Höhenaufschlag als konservative Reserve erhalten.
      // Kein zusätzlicher negativer Höhenbonus.
      if (ascentKwh + descentCreditKwh < 0) {
        ascentKwh = 0;
        descentCreditKwh = 0;
      }

      elevationMode = "conservative";
    }
  }

  const energyKwh =
    baseKwh +
    ascentKwh +
    descentCreditKwh +
    historicalElevationAdjustmentKwh;

  return {
    historical,
    fallbackModel: null,
    baseWhPerKm: historical.baseWhPerKm,
    elevationMode,
    historicalElevationAdjustmentKwh,
    energyKwh,
    whPerKm:
      energyKwh * 1000 /
      input.distanceKm,
    breakdown: {
      baseKwh,
      speedAdjustmentKwh: 0,
      ascentKwh,
      descentCreditKwh,
      referenceSpeedKmh:
        historical.referenceSpeedKmh,
      speedFactor: 1,
    },
  };
}
