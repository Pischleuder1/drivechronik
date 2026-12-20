import { describe, expect, it } from "vitest";

import {
  buildVehicleChargingProfile,
  type ChargingProfilePointRow,
} from "./chargingProfile";

function rowsForSession(
  sessionId: number,
): ChargingProfilePointRow[] {
  return [10, 15, 20].map((soc, index) => ({
    chargeSessionId: sessionId,
    ts: new Date(index * 180_000),
    soc,
    powerKw: 60,
    outsideTemp: 20,
  }));
}

describe("Personal vehicle charging profile", () => {
  it("uses fallback for an empty history", () => {
    const result = buildVehicleChargingProfile(
      [], [], 60,
    );

    expect(result.historySessionCount).toBe(0);
    expect(result.measuredBandCount).toBe(0);
    expect(result.fallbackBandCount).toBe(20);
    expect(result.source).toBe("fallback");
    expect(result.dataStatus).toBe("ok");
  });

  it("reports measured and estimated ranges", () => {
    const rows = [
      ...rowsForSession(1),
      ...rowsForSession(2),
      ...rowsForSession(3),
    ];

    const result = buildVehicleChargingProfile(
      [1, 2, 3], rows, 60,
    );

    expect(result.historySessionCount).toBe(3);
    expect(result.sessionsWithPoints).toBe(3);
    expect(result.measuredBandCount).toBe(2);
    expect(result.fallbackBandCount).toBe(18);
    expect(result.source).toBe("mixed");
    expect(result.curve[2]!.powerKw).toBeCloseTo(60);
  });

  it("ignores points from unrelated sessions", () => {
    const rows = [
      ...rowsForSession(1),
      ...rowsForSession(2),
      ...rowsForSession(999),
    ];

    const result = buildVehicleChargingProfile(
      [1, 2], rows, 60,
    );

    expect(result.historySessionCount).toBe(2);
    expect(result.measuredBandCount).toBe(0);
    expect(result.source).toBe("fallback");
  });

  it("handles sessions without measurement data", () => {
    const result = buildVehicleChargingProfile(
      [1, 2, 3],
      rowsForSession(1),
      60,
    );

    expect(result.historySessionCount).toBe(3);
    expect(result.sessionsWithPoints).toBe(1);
    expect(result.measuredBandCount).toBe(0);
  });

  it("ignores invalid measurement rows", () => {
    const rows: ChargingProfilePointRow[] = [
      {
        chargeSessionId: 1,
        ts: new Date(NaN),
        soc: 10,
        outsideTemp: null,
        powerKw: null,
      },
      {
        chargeSessionId: 1,
        ts: new Date(0),
        soc: 110,
        outsideTemp: null,
        powerKw: null,
      },
    ];

    const result = buildVehicleChargingProfile(
      [1], rows, 60,
    );

    expect(result.sessionsWithPoints).toBe(0);
    expect(result.source).toBe("fallback");
  });

  it("deduplicates history session IDs", () => {
    const result = buildVehicleChargingProfile(
      [1, 1, 1],
      rowsForSession(1),
      60,
    );

    expect(result.historySessionCount).toBe(1);
    expect(result.measuredBandCount).toBe(0);
  });

  it("distinguishes database errors from empty history", () => {
    const result = buildVehicleChargingProfile(
      [], [], 60, "unavailable",
    );

    expect(result.source).toBe("fallback");
    expect(result.dataStatus).toBe("unavailable");
    expect(result.curve).toHaveLength(20);
  });
});
