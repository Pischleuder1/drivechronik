import {
  buildChargingCurve,
  type ChargingCurveBand,
} from "./chargingCurve";

import type {
  ChargeAnalyticsPoint,
} from "../chargeAnalyticsTypes";

export interface ChargingProfilePointRow {
  chargeSessionId: number;
  ts: Date;
  soc: number | null;
  powerKw: number | null;
  outsideTemp: number | null;
}

export interface VehicleChargingProfile {
  curve: ChargingCurveBand[];
  historySessionCount: number;
  sessionsWithPoints: number;
  measuredBandCount: number;
  fallbackBandCount: number;
  source: "measured" | "mixed" | "fallback";
  dataStatus: "ok" | "unavailable";
}

export function buildVehicleChargingProfile(
  sessionIds: number[],
  rows: ChargingProfilePointRow[],
  capacityKwh: number,
  dataStatus: "ok" | "unavailable" = "ok",
): VehicleChargingProfile {

  const uniqueIds = [...new Set(sessionIds)];

  const pointsBySession = new Map<
    number,
    ChargeAnalyticsPoint[]
  >();

  for (const id of uniqueIds) {
    pointsBySession.set(id, []);
  }

  for (const row of rows) {
    const points = pointsBySession.get(
      row.chargeSessionId,
    );

    // Keine Messwerte anderer Fahrzeuge/Sessions.
    if (!points) continue;

    const ts = row.ts.getTime();

    if (
      !Number.isFinite(ts) ||
      row.soc == null ||
      !Number.isFinite(row.soc) ||
      row.soc < 0 ||
      row.soc > 100
    ) {
      continue;
    }

    points.push({
      ts,
      soc: row.soc,
      powerKw: row.powerKw,
      outsideTemp: row.outsideTemp,
    });
  }

  const sessions = uniqueIds.map(id => ({
    id,
    points: pointsBySession.get(id) ?? [],
  }));

  const curve = buildChargingCurve(
    sessions,
    capacityKwh,
  );

  const measuredBandCount = curve.filter(
    band => band.source === "measured",
  ).length;

  const fallbackBandCount =
    curve.length - measuredBandCount;

  return {
    curve,
    historySessionCount: uniqueIds.length,
    sessionsWithPoints: sessions.filter(
      session => session.points.length >= 2,
    ).length,
    measuredBandCount,
    fallbackBandCount,
    source:
      measuredBandCount === 0
        ? "fallback"
        : fallbackBandCount === 0
          ? "measured"
          : "mixed",
    dataStatus,
  };
}
