import { describe, expect, it } from "vitest";

import {
  estimateHistoricalConsumption,
  type HistoricalDriveSample,
} from "./historicalConsumption.js";

function drive(
  distanceKm: number,
  avgSpeedKmh: number,
  tempC: number,
  avgConsumptionWhKm: number,
): HistoricalDriveSample {
  return {
    distanceKm,
    avgSpeedKmh,
    tempC,
    avgConsumptionWhKm,
    energyIsEstimated: true,
  };
}

const input = {
  distanceKm: 143,
  avgSpeedKmh: 89,
  tempC: 5,
};

const history = [
  drive(90, 95, 8, 185),
  drive(130, 99, 8, 215),
  drive(90, 84, 1, 220),
  drive(150, 92, 1, 250),
  drive(170, 90, 1, 240),
  drive(80, 70, 7, 185),
];

describe("adaptive historical consumption", () => {
  it("uses comparable winter long-distance drives", () => {
    const result = estimateHistoricalConsumption(
      input,
      history,
    );

    expect(result?.source).toBe("comparable");
    expect(result?.sampleCount).toBe(5);
    expect(result?.baseWhPerKm).toBeCloseTo(226.5, 1);
  });

  it("does not allow short journeys to distort long trips", () => {
    const shortTrips = Array.from(
      { length: 78 },
      () => drive(3.5, 35, 5, 350),
    );

    const result = estimateHistoricalConsumption(
      input,
      [...history, ...shortTrips],
    );

    expect(result?.sampleCount).toBe(5);
    expect(result?.baseWhPerKm).toBeCloseTo(226.5, 1);
  });

  it("weights consumption by distance", () => {
    const result = estimateHistoricalConsumption(
      input,
      [
        drive(100, 89, 5, 180),
        drive(150, 89, 5, 200),
        drive(200, 89, 5, 240),
      ],
    );

    expect(result?.baseWhPerKm)
      .toBeCloseTo(213.3333, 3);
  });

  it("excludes drives at very different temperatures", () => {
    const result = estimateHistoricalConsumption(
      input,
      [
        ...history,
        drive(150, 89, 30, 120),
      ],
    );

    expect(result?.sampleCount).toBe(5);
  });

  it("extends the comparison if strict data is sparse", () => {
    const result = estimateHistoricalConsumption(
      input,
      [
        drive(100, 70, 5, 180),
        drive(110, 71, 5, 190),
        drive(120, 72, 5, 200),
      ],
    );

    expect(result?.source).toBe("extended");
    expect(result?.confidence).toBe("limited");
  });

  it("does not claim a reliable result from two drives", () => {
    expect(
      estimateHistoricalConsumption(
        input,
        history.slice(0, 2),
      ),
    ).toBeNull();
  });

  it("reports uncertainty with estimated energy", () => {
    const result = estimateHistoricalConsumption(
      input,
      history,
    );

    expect(result?.estimatedSampleCount).toBe(5);
    expect(result?.confidence).toBe("limited");
  });

  it("ignores invalid consumption values", () => {
    expect(
      estimateHistoricalConsumption(
        input,
        [
          drive(150, 89, 5, NaN),
          drive(150, 89, 5, Infinity),
          drive(150, 89, 5, -50),
        ],
      ),
    ).toBeNull();
  });

  it("returns no result for invalid route parameters", () => {
    expect(
      estimateHistoricalConsumption(
        {...input, distanceKm: 0},
        history,
      ),
    ).toBeNull();
  });
});

describe("historical consumption robustness", () => {
  const normal = [
    drive(100, 89, 5, 190),
    drive(110, 89, 5, 200),
    drive(120, 89, 5, 205),
    drive(130, 89, 5, 210),
    drive(140, 89, 5, 215),
    drive(150, 89, 5, 220),
    drive(160, 89, 5, 225),
    drive(170, 89, 5, 230),
  ];

  it("removes an extreme high consumption outlier", () => {
    const result = estimateHistoricalConsumption(
      input,
      [...normal, drive(150, 89, 5, 900)],
    );

    expect(result?.candidateCount).toBe(9);
    expect(result?.sampleCount).toBe(8);
    expect(result?.excludedOutlierCount).toBe(1);
    expect(result?.observedMaxWhPerKm).toBe(230);
  });

  it("removes an extreme low consumption outlier", () => {
    const result = estimateHistoricalConsumption(
      input,
      [...normal, drive(150, 89, 5, 10)],
    );

    expect(result?.excludedOutlierCount).toBe(1);
    expect(result?.observedMinWhPerKm).toBe(190);
  });

  it("preserves realistic high winter consumption", () => {
    const result = estimateHistoricalConsumption(
      input,
      [...normal, drive(150, 89, 5, 270)],
    );

    expect(result?.excludedOutlierCount).toBe(0);
    expect(result?.observedMaxWhPerKm).toBe(270);
  });

  it("does not remove observations from small samples", () => {
    const result = estimateHistoricalConsumption(
      input,
      [
        drive(100, 89, 5, 190),
        drive(150, 89, 5, 220),
        drive(180, 89, 5, 350),
      ],
    );

    expect(result?.sampleCount).toBe(3);
    expect(result?.excludedOutlierCount).toBe(0);
    expect(result?.confidence).toBe("limited");
  });

  it("reports the observed historical consumption range", () => {
    const result = estimateHistoricalConsumption(
      input,
      normal,
    );

    expect(result?.observedMinWhPerKm).toBe(190);
    expect(result?.observedMaxWhPerKm).toBe(230);
    expect(result?.confidence).toBe("medium");
  });

  it("is independent of the order of historical drives", () => {
    const result = estimateHistoricalConsumption(
      input,
      normal,
    );

    const reversed = estimateHistoricalConsumption(
      input,
      [...normal].reverse(),
    );

    expect(reversed?.baseWhPerKm)
      .toBeCloseTo(result!.baseWhPerKm, 8);
  });
});
