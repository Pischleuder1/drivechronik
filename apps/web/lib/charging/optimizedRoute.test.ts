import { describe, expect, it } from "vitest";

import { buildChargingCurve } from "./chargingCurve";

import {
  selectOptimizedChargingStop,
  buildOptimizedChargingStop,
  type OptimizedChargingPlanInput,
} from "./planner";

import {
  recalculateOptimizedStops,
} from "./recalculateStops";

import {
  validateChargingLegs,
} from "./validateLegs";

import type { ChargingSite } from "./types";

function site(id: string, lat: number): ChargingSite {
  return {
    id,
    name: id,
    lat,
    lon: 8,
    network: "tesla",
    powerKw: 250,
    stalls: 8,
    openToAllEvs: true,
    pricePerKwhEur: null,
    priceSource: null,
    priceUpdatedAt: null,
    source: "test",
  };
}

const curve = buildChargingCurve([], 60);

const geometry: [number, number][] = [
  [52, 8],
  [52.5, 8],
  [53.25, 8],
  [53.75, 8],
];

const stations = [
  site("A", 52.5),
  site("B", 53.25),
];

const input: OptimizedChargingPlanInput = {
  startSoc: 50,
  capacityKwh: 60,
  routeDistanceKm: 350,
  energyKwh: 70,
  targetArrivalSoc: 10,
  minimumStopArrivalSoc: 10,
  strategy: "fewest-stops",
  maxDepartureSoc: 100,
  curve,
};

describe("Optimized route integration", () => {
  it("plans a single stop above 90 percent", () => {
    const result = selectOptimizedChargingStop(
      stations,
      geometry,
      input,
    );

    expect(result.planningComplete).toBe(true);
    expect(result.stops).toHaveLength(1);
    expect(result.stops[0]!.departureSoc)
      .toBeGreaterThan(90);
  });

  it("preserves the custom charging limit", () => {
    const result = selectOptimizedChargingStop(
      stations,
      geometry,
      {
        ...input,
        strategy: "custom",
        maxDepartureSoc: 80,
      },
    );

    expect(result.planningComplete).toBe(true);
    expect(result.stops).toHaveLength(2);

    for (const stop of result.stops) {
      expect(stop.departureSoc)
        .toBeLessThanOrEqual(80);
    }
  });

  it("excludes ferries from driving energy", () => {
    const result = selectOptimizedChargingStop(
      [],
      geometry,
      {
        ...input,
        startSoc: 80,
        energyKwh: 60,
        initialRouteDistanceKm: 200,
        nonDrivingSegmentsKm: [
          { startKm: 100, endKm: 200 },
        ],
      },
    );

    expect(result.planningComplete).toBe(true);
    expect(result.stops).toHaveLength(0);
    expect(result.plannedArrivalSoc!)
      .toBeCloseTo(20);
  });

  it("supports verified first stops close to start", () => {
    const result = selectOptimizedChargingStop(
      [site("near", 52)],
      [[52, 8], [52.1, 8]],
      {
        ...input,
        startSoc: 3,
        routeDistanceKm: 20,
        energyKwh: 4,
        allowedFirstStopIds: ["tesla:near"],
        verifiedFirstStop: {
          siteKey: "tesla:near",
          routeDistanceKm: 2,
        },
      },
    );

    expect(result.planningComplete).toBe(true);
    expect(result.stops).toHaveLength(1);
    expect(result.stops[0]!.arrivalSoc)
      .toBeGreaterThan(0);
  });

  it("keeps required final charging above 90 percent", () => {
    const legs = [100_000, 250_000];

    const result = recalculateOptimizedStops(
      legs, [95], 50, 60, 70, 10, 100,
    );

    expect(result).not.toBeNull();

    expect(result!.stops[0]!.departureSoc)
      .toBeGreaterThan(90);

    expect(result!.plannedArrivalSoc)
      .toBeCloseTo(10);

    expect(validateChargingLegs(
      legs,
      result!.stops,
      50, 60, 70, 10,
    )).toBe(true);
  });

  it("rejects a route exceeding a custom limit", () => {
    expect(recalculateOptimizedStops(
      [100_000, 250_000],
      [80],
      50, 60, 70, 10, 80,
    )).toBeNull();
  });

  it("preserves intermediate optimized targets", () => {
    const result = recalculateOptimizedStops(
      [100_000, 150_000, 100_000],
      [65, 50],
      50, 60, 70, 10, 100,
    );

    expect(result).not.toBeNull();
    expect(result!.stops[0]!.departureSoc)
      .toBeCloseTo(65);

    expect(result!.plannedArrivalSoc)
      .toBeCloseTo(10);
  });

  it("uses the charging curve for actual stops", () => {
    const low = buildOptimizedChargingStop(
      stations[0]!,
      100, 20, 40, 60, curve,
    );

    const high = buildOptimizedChargingStop(
      stations[0]!,
      100, 80, 100, 60, curve,
    );

    expect(low.energyAddedKwh)
      .toBeCloseTo(high.energyAddedKwh);

    expect(high.chargingMinutes)
      .toBeGreaterThan(low.chargingMinutes);
  });
});
