import { describe, expect, it } from "vitest";

import {
  predictWeightedFallback,
} from "./weightedFallback.js";

import {
  predictAdaptiveConsumption,
} from "./adaptiveConsumption.js";

const history = [
  {
    distanceKm: 5,
    avgConsumptionWhKm: 300,
    avgSpeedKmh: 30,
    tempC: 5,
    energyIsEstimated: true,
  },
  {
    distanceKm: 10,
    avgConsumptionWhKm: 220,
    avgSpeedKmh: 40,
    tempC: 5,
    energyIsEstimated: true,
  },
  {
    distanceKm: 20,
    avgConsumptionWhKm: 190,
    avgSpeedKmh: 50,
    tempC: 5,
    energyIsEstimated: true,
  },
];

const input = {
  distanceKm: 143,
  avgSpeedKmh: 89,
  tempC: 5,
  ascentM: 0,
  descentM: 0,
  baseWhPerKm: 210,
  referenceSpeedKmh: 43,
};

describe("weighted consumption fallback", () => {
  it("uses distance weighted historical consumption", () => {
    const result = predictWeightedFallback(
      input,
      history,
      true,
    );

    expect(
      result!.breakdown.baseKwh * 1000 / 143,
    ).toBeCloseTo(214.2857, 3);
  });

  it("avoids the excessive legacy speed factor", () => {
    const result = predictWeightedFallback(
      input,
      history,
      true,
    );

    expect(result!.whPerKm).toBeLessThan(280);

    expect(result!.breakdown.speedFactor)
      .toBeLessThan(1.3);
  });

  it("does not grant an uncalibrated low-speed discount", () => {
    const result = predictWeightedFallback(
      {...input, avgSpeedKmh: 20},
      history,
      true,
    );

    expect(result!.breakdown.speedAdjustmentKwh)
      .toBe(0);
  });

  it("requires sufficient historical data", () => {
    expect(
      predictWeightedFallback(
        input,
        history.slice(0, 2),
        true,
      ),
    ).toBeNull();
  });

  it("integrates the weighted model without matching long trips", () => {
    const result = predictAdaptiveConsumption({
      ...input,
      history,
      elevationAvailable: true,
    });

    expect(result.historical).toBeNull();

    expect(result.fallbackModel)
      .toBe("weighted-physics");
  });

  it("retains legacy fallback when no history exists", () => {
    const result = predictAdaptiveConsumption({
      ...input,
      history: [],
      elevationAvailable: true,
    });

    expect(result.fallbackModel).toBe("legacy");
  });

  it("avoids an unsupported downhill bonus", () => {
    const result = predictWeightedFallback(
      {...input, ascentM: 0, descentM: 800},
      history,
      true,
    );

    expect(result!.breakdown.descentCreditKwh)
      .toBe(0);
  });
});
