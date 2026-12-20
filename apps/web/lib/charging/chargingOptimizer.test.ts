import { describe, expect, it } from "vitest";

import { buildChargingCurve } from "./chargingCurve";

import {
  optimizeChargingStops,
  type ChargingCandidate,
  type ChargingOptimizerInput,
} from "./chargingOptimizer";

function station(
  id: string,
  distance: number,
  offRouteDistanceKm = 0,
  powerKw = 250,
): ChargingCandidate {
  return {
    routeDistanceKm: distance,
    drivingDistanceKm: distance,
    offRouteDistanceKm,
    site: {
      id,
      name: id,
      lat: 52,
      lon: 8,
      network: "tesla",
      powerKw,
      stalls: 8,
      openToAllEvs: true,
      pricePerKwhEur: null,
      priceSource: null,
      priceUpdatedAt: null,
      source: "test",
    },
  };
}

const input: ChargingOptimizerInput = {
  startSoc: 50,
  targetArrivalSoc: 10,
  minimumStopArrivalSoc: 10,
  capacityKwh: 60,
  drivingDistanceKm: 350,
  energyKwh: 70,
  strategy: "fastest",
  curve: buildChargingCurve([], 60),
};

const stations = [
  station("A", 100),
  station("B", 250),
];

describe("Charging strategy optimizer", () => {
  it("plans a possible route", () => {
    const result = optimizeChargingStops(
      stations,
      input,
    );

    expect(result.complete).toBe(true);
    expect(result.plannedArrivalSoc!)
      .toBeGreaterThanOrEqual(9.999);
  });

  it("uses more than 90 percent to avoid a stop", () => {
    const result = optimizeChargingStops(
      stations,
      { ...input, strategy: "fewest-stops" },
    );

    expect(result.complete).toBe(true);
    expect(result.stops).toHaveLength(1);
    expect(result.stops[0]!.departureSoc)
      .toBeGreaterThan(90);
    expect(result.stops[0]!.departureSoc)
      .toBeLessThanOrEqual(100);
  });

  it("prefers shorter charging time if faster", () => {
    const fastest = optimizeChargingStops(
      stations,
      input,
    );

    const fewest = optimizeChargingStops(
      stations,
      { ...input, strategy: "fewest-stops" },
    );

    expect(fastest.stops).toHaveLength(2);
    expect(fastest.estimatedExtraMinutes!)
      .toBeLessThan(fewest.estimatedExtraMinutes!);
  });

  it("respects a custom 80 percent charging limit", () => {
    const result = optimizeChargingStops(
      stations,
      {
        ...input,
        strategy: "custom",
        maxDepartureSoc: 80,
      },
    );

    expect(result.complete).toBe(true);
    expect(result.stops).toHaveLength(2);

    for (const stop of result.stops) {
      expect(stop.departureSoc)
        .toBeLessThanOrEqual(80);
    }
  });

  it("detects an unreachable route at a low limit", () => {
    const result = optimizeChargingStops(
      [stations[0]!],
      {
        ...input,
        strategy: "custom",
        maxDepartureSoc: 80,
      },
    );

    expect(result.complete).toBe(false);
  });

  it("does not charge if the destination is reachable", () => {
    const result = optimizeChargingStops(
      stations,
      {
        ...input,
        startSoc: 100,
        energyKwh: 20,
      },
    );

    expect(result.complete).toBe(true);
    expect(result.stops).toHaveLength(0);
    expect(result.estimatedExtraMinutes).toBe(0);
  });

  it("rejects unverified first charging stops", () => {
    const result = optimizeChargingStops(
      stations,
      {
        ...input,
        allowedFirstStopIds: ["tesla:B"],
      },
    );

    expect(result.complete).toBe(false);
  });

  it("supports verified stops with low initial SOC", () => {
    const result = optimizeChargingStops(
      [station("near", 2)],
      {
        ...input,
        startSoc: 3,
        drivingDistanceKm: 20,
        energyKwh: 4,
        allowedFirstStopIds: ["tesla:near"],
      },
    );

    expect(result.complete).toBe(true);
    expect(result.stops).toHaveLength(1);
    expect(result.stops[0]!.arrivalSoc)
      .toBeGreaterThan(0);
  });

  it("avoids unnecessary station detours", () => {
    const result = optimizeChargingStops(
      [
        station("far", 100, 8),
        station("near", 100, 0),
        station("B", 250),
      ],
      { ...input, strategy: "fewest-stops" },
    );

    expect(result.complete).toBe(true);
    expect(result.stops[0]!.site.id).toBe("near");
  });

  it("uses faster stations at equivalent locations", () => {
    const result = optimizeChargingStops(
      [
        station("slow", 100, 0, 50),
        station("fast", 100, 0, 250),
      ],
      { ...input, strategy: "fewest-stops" },
    );

    expect(result.complete).toBe(true);
    expect(result.stops[0]!.site.id).toBe("fast");
  });
});
