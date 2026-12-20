import { describe, expect, it } from "vitest";

import {
  buildChargingCurve,
  estimateChargingDuration,
} from "./chargingCurve";

function session(id: number) {
  return {
    id,
    points: [10, 15, 20].map((soc, index) => ({
      ts: index * 180_000,
      soc,
      powerKw: 60,
      outsideTemp: 20,
    })),
  };
}

describe("SoC-dependent charging curve", () => {
  it("covers the complete 0 to 100 percent range", () => {
    const curve = buildChargingCurve([], 60);

    expect(curve).toHaveLength(20);
    expect(curve[0]!.fromSoc).toBe(0);
    expect(curve[19]!.toSoc).toBe(100);
  });

  it("uses measured values from three sessions", () => {
    const curve = buildChargingCurve(
      [session(1), session(2), session(3)],
      60,
    );

    expect(curve[2]!.source).toBe("measured");
    expect(curve[2]!.sampleCount).toBe(3);
    expect(curve[2]!.powerKw).toBeCloseTo(60);
  });

  it("uses fallback with too few sessions", () => {
    const curve = buildChargingCurve(
      [session(1), session(2)],
      60,
    );

    expect(curve[2]!.source).toBe("fallback");
  });

  it("does not extrapolate unmeasured high SOC", () => {
    const curve = buildChargingCurve(
      [session(1), session(2), session(3)],
      60,
    );

    expect(curve[19]!.source).toBe("fallback");
  });

  it("does not count the same session twice", () => {
    const curve = buildChargingCurve(
      [session(1), session(1), session(1)],
      60,
    );

    expect(curve[2]!.sampleCount).toBe(1);
    expect(curve[2]!.source).toBe("fallback");
  });

  it("rejects long measurement gaps", () => {
    const sessions = [1, 2, 3].map(id => ({
      id,
      points: [
        {
          ts: 0,
          soc: 10,
          powerKw: 60,
          outsideTemp: 20,
        },
        {
          ts: 600_000,
          soc: 15,
          powerKw: 60,
          outsideTemp: 20,
        },
      ],
    }));

    const curve = buildChargingCurve(sessions, 60);

    expect(curve[2]!.sampleCount).toBe(0);
    expect(curve[2]!.source).toBe("fallback");
  });

  it("estimates slower charging above 80 percent", () => {
    const curve = buildChargingCurve([], 60);

    const low = estimateChargingDuration(
      20, 40, 60, 250, curve,
    );

    const high = estimateChargingDuration(
      80, 100, 60, 250, curve,
    );

    expect(high.minutes).toBeGreaterThan(low.minutes);
    expect(high.fallbackEnergyKwh).toBeCloseTo(12);
  });

  it("respects station power", () => {
    const curve = buildChargingCurve([], 60);

    const result = estimateChargingDuration(
      20, 40, 60, 50, curve,
    );

    expect(result.minutes).toBeCloseTo(14.4);
  });

  it("handles fractional SOC intervals", () => {
    const curve = buildChargingCurve([], 60);

    const result = estimateChargingDuration(
      82.5, 97.5, 60, 250, curve,
    );

    expect(result.fallbackEnergyKwh).toBeCloseTo(9);
    expect(result.minutes).toBeGreaterThan(0);
  });

  it("estimates measured charging duration", () => {
    const curve = buildChargingCurve(
      [session(1), session(2), session(3)],
      60,
    );

    const result = estimateChargingDuration(
      10, 20, 60, 250, curve,
    );

    expect(result.minutes).toBeCloseTo(6);
    expect(result.measuredEnergyKwh).toBeCloseTo(6);
    expect(result.fallbackEnergyKwh).toBe(0);
  });

  it("returns zero when no charge is needed", () => {
    const curve = buildChargingCurve([], 60);

    const result = estimateChargingDuration(
      80, 80, 60, 250, curve,
    );

    expect(result.minutes).toBe(0);
  });

  it("rejects invalid SOC inputs", () => {
    const curve = buildChargingCurve([], 60);

    expect(() => estimateChargingDuration(
      80, 110, 60, 250, curve,
    )).toThrow(RangeError);

    expect(() => estimateChargingDuration(
      90, 80, 60, 250, curve,
    )).toThrow(RangeError);
  });
});
