import {
  GRAVITY_WH_PER_M,
  DESCENT_REGEN_FRACTION,
  type ConsumptionPrediction,
  type PredictConsumptionInput,
} from "./consumption.js";

import type {
  HistoricalDriveSample,
} from "./historicalConsumption.js";

// Physikalisch orientierte, allgemeine Modellannahme.
// Kein fahrzeugspezifisch kalibrierter Luftwiderstandsbeiwert.
export const FALLBACK_AERO_COEFFICIENT = 0.009;

export function predictWeightedFallback(
  input: PredictConsumptionInput,
  history: readonly HistoricalDriveSample[],
  elevationAvailable: boolean,
): ConsumptionPrediction | null {
  if (
    !Number.isFinite(input.distanceKm) ||
    input.distanceKm <= 0 ||
    !Number.isFinite(input.avgSpeedKmh) ||
    input.avgSpeedKmh <= 0
  ) {
    return null;
  }

  const valid = history.filter(d =>
    Number.isFinite(d.distanceKm) &&
    d.distanceKm >= 2 &&
    Number.isFinite(d.avgConsumptionWhKm) &&
    d.avgConsumptionWhKm > 0
  );

  if (valid.length < 3) {
    return null;
  }

  const binStart =
    Math.floor(input.tempC / 5) * 5;

  const sameTemperature = valid.filter(d =>
    d.tempC != null &&
    Number.isFinite(d.tempC) &&
    d.tempC >= binStart &&
    d.tempC < binStart + 5
  );

  const samples =
    sameTemperature.length >= 3
      ? sameTemperature
      : valid;

  const totalKm = samples.reduce(
    (sum, d) => sum + d.distanceKm,
    0,
  );

  const baseWhPerKm = samples.reduce(
    (sum, d) =>
      sum + d.avgConsumptionWhKm * d.distanceKm,
    0,
  ) / totalKm;

  const speedSamples = samples.filter(d =>
    d.avgSpeedKmh != null &&
    Number.isFinite(d.avgSpeedKmh) &&
    d.avgSpeedKmh > 0
  );

  const speedKm = speedSamples.reduce(
    (sum, d) => sum + d.distanceKm,
    0,
  );

  const referenceSpeedKmh =
    speedKm > 0
      ? speedSamples.reduce(
          (sum, d) =>
            sum + d.avgSpeedKmh! * d.distanceKm,
          0,
        ) / speedKm
      : input.referenceSpeedKmh &&
        input.referenceSpeedKmh > 0
        ? input.referenceSpeedKmh
        : 45;

  const speedAdjustmentWhPerKm = Math.max(
    0,
    FALLBACK_AERO_COEFFICIENT *
      (
        input.avgSpeedKmh ** 2 -
        referenceSpeedKmh ** 2
      ),
  );

  const baseKwh =
    baseWhPerKm * input.distanceKm / 1000;

  const speedAdjustmentKwh =
    speedAdjustmentWhPerKm *
    input.distanceKm / 1000;

  let ascentKwh = 0;
  let descentCreditKwh = 0;

  if (elevationAvailable) {
    ascentKwh =
      Math.max(0, input.ascentM) *
      GRAVITY_WH_PER_M / 1000;

    descentCreditKwh =
      -Math.max(0, input.descentM) *
      GRAVITY_WH_PER_M *
      DESCENT_REGEN_FRACTION / 1000;

    if (ascentKwh + descentCreditKwh < 0) {
      ascentKwh = 0;
      descentCreditKwh = 0;
    }
  }

  const energyKwh =
    baseKwh +
    speedAdjustmentKwh +
    ascentKwh +
    descentCreditKwh;

  return {
    energyKwh,
    whPerKm:
      energyKwh * 1000 / input.distanceKm,
    breakdown: {
      baseKwh,
      speedAdjustmentKwh,
      ascentKwh,
      descentCreditKwh,
      referenceSpeedKmh,
      speedFactor:
        1 + speedAdjustmentWhPerKm / baseWhPerKm,
    },
  };
}
