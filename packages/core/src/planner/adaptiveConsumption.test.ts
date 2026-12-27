import { describe, expect, it } from "vitest";

import {
  predictAdaptiveConsumption,
  type AdaptiveConsumptionInput,
} from "./adaptiveConsumption.js";

import {
  predictConsumption,
} from "./consumption.js";

const history = [
  {
    distanceKm: 100,
    avgConsumptionWhKm: 220,
    avgSpeedKmh: 85,
    tempC: 5,
    energyIsEstimated: true,
  },
  {
    distanceKm: 150,
    avgConsumptionWhKm: 220,
    avgSpeedKmh: 90,
    tempC: 3,
    energyIsEstimated: true,
  },
  {
    distanceKm: 200,
    avgConsumptionWhKm: 220,
    avgSpeedKmh: 95,
    tempC: 7,
    energyIsEstimated: true,
  },
];

const input: AdaptiveConsumptionInput = {
  distanceKm: 143,
  avgSpeedKmh: 89,
  tempC: 5,
  ascentM: 391,
  descentM: 427,
  baseWhPerKm: 210,
  referenceSpeedKmh: 43,
  history,
  elevationAvailable: true,
};

describe("adaptive route consumption", () => {
  it("uses comparable drives instead of legacy speed factor", () => {
    const result = predictAdaptiveConsumption(input);

    expect(result.historical?.sampleCount).toBe(3);
    expect(result.breakdown.speedFactor).toBe(1);
    expect(result.breakdown.speedAdjustmentKwh).toBe(0);
    expect(result.breakdown.baseKwh).toBeCloseTo(31.46, 2);
    expect(result.energyKwh).toBeLessThan(35);
  });

  it("does not apply historic terrain twice", () => {
    const result = predictAdaptiveConsumption({
      ...input,
      ascentM: 429,
      descentM: 429,
      history: history.map(sample => ({
        ...sample,
        ascentM: sample.distanceKm * 3,
        descentM: sample.distanceKm * 3,
      })),
    });

    expect(result.elevationMode).toBe("relative");
    expect(result.energyKwh).toBeCloseTo(31.46, 2);
  });

  it("charges only the additional terrain energy", () => {
    const result = predictAdaptiveConsumption({
      ...input,
      ascentM: 429,
      descentM: 0,
      history: history.map(sample => ({
        ...sample,
        ascentM: sample.distanceKm,
        descentM: 0,
      })),
    });

    expect(result.elevationMode).toBe("relative");
    expect(result.energyKwh).toBeCloseTo(33.033, 3);
  });

  it("uses a conservative terrain estimate when history is missing", () => {
    const result = predictAdaptiveConsumption(input);

    expect(result.elevationMode).toBe("conservative");
    expect(result.energyKwh)
      .toBeGreaterThan(result.breakdown.baseKwh);
  });

  it("does not apply an unsupported downhill bonus", () => {
    const result = predictAdaptiveConsumption({
      ...input,
      ascentM: 0,
      descentM: 500,
    });

    expect(result.energyKwh).toBeCloseTo(31.46, 2);
  });

  it("handles unavailable route elevation", () => {
    const result = predictAdaptiveConsumption({
      ...input,
      elevationAvailable: false,
    });

    expect(result.elevationMode).toBe("unavailable");
    expect(result.energyKwh).toBeCloseTo(31.46, 2);
  });

  it("retains the legacy prediction without matching drives", () => {
    const result = predictAdaptiveConsumption({
      ...input,
      history: [],
    });

    const legacy = predictConsumption(input);

    expect(result.historical).toBeNull();
    expect(result.energyKwh).toBeCloseTo(
      legacy.energyKwh,
      8,
    );
  });

  it("does not use insufficient historical elevation data", () => {
    const result = predictAdaptiveConsumption({
      ...input,
      history: history.map((sample, index) => ({
        ...sample,
        ascentM: index === 0 ? 300 : null,
        descentM: index === 0 ? 300 : null,
      })),
    });

    expect(result.historical?.elevationSampleCount).toBe(1);
    expect(result.elevationMode).toBe("conservative");
  });
});
