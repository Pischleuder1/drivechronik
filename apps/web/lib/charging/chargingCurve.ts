import {
  durationBetweenSoc,
  median,
} from "../chargeAnalyticsLogic";

import type {
  ChargeAnalyticsSession,
  ChargeAnalyticsPoint,
} from "../chargeAnalyticsTypes";

export interface ChargingCurveBand {
  fromSoc: number;
  toSoc: number;
  powerKw: number;
  sampleCount: number;
  source: "measured" | "fallback";
}

export interface ChargingDuration {
  minutes: number;
  measuredEnergyKwh: number;
  fallbackEnergyKwh: number;
}

type ChargingSession = Pick<
  ChargeAnalyticsSession,
  "id" | "points"
>;

const MIN_SESSIONS = 3;
const MAX_SAMPLE_GAP_MS = 300_000;
const UNKNOWN_STATION_POWER_KW = 120;

const FALLBACK_POWER_KW = [
  50, 80, 110, 125,
  130, 125, 120, 110,
  100, 95, 85, 75,
  65, 55, 45, 37,
  30, 22, 15, 8,
];

function validCapacity(capacityKwh: number): boolean {
  return Number.isFinite(capacityKwh) &&
    capacityKwh > 0;
}

function validSoc(soc: number): boolean {
  return Number.isFinite(soc) &&
    soc >= 0 &&
    soc <= 100;
}

function normalizeSession(
  points: ChargeAnalyticsPoint[],
): ChargeAnalyticsPoint[][] {
  const valid = points
    .filter(
      (point) =>
        Number.isFinite(point.ts) &&
        point.soc != null &&
        validSoc(point.soc),
    )
    .sort((a, b) => a.ts - b.ts);

  const segments: ChargeAnalyticsPoint[][] = [];

  let current: ChargeAnalyticsPoint[] = [];

  for (const point of valid) {
    const previous = current[current.length - 1];

    if (
      previous &&
      (
        point.ts <= previous.ts ||
        point.ts - previous.ts > MAX_SAMPLE_GAP_MS ||
        point.soc! < previous.soc!
      )
    ) {
      if (current.length >= 2) {
        segments.push(current);
      }

      current = [];
    }

    current.push(point);
  }

  if (current.length >= 2) {
    segments.push(current);
  }

  return segments;
}

export function buildChargingCurve(
  sessions: ChargingSession[],
  capacityKwh: number,
): ChargingCurveBand[] {
  if (!validCapacity(capacityKwh)) {
    throw new RangeError("Invalid battery capacity");
  }

  // Pro Session hoechstens ein Messwert pro SoC-Band.
  const uniqueSessions = [
    ...new Map(
      sessions.map(session => [session.id, session]),
    ).values(),
  ];

  const normalized = uniqueSessions.map(
    session => normalizeSession(session.points),
  );

  return FALLBACK_POWER_KW.map(
    (fallbackPower, index) => {
      const fromSoc = index * 5;
      const toSoc = fromSoc + 5;

      const bandEnergyKwh =
        capacityKwh * (toSoc - fromSoc) / 100;

      const values: number[] = [];

      for (const segments of normalized) {
        for (const points of segments) {
          const seconds = durationBetweenSoc(
            points,
            fromSoc,
            toSoc,
          );

          if (seconds == null || seconds <= 0) {
            continue;
          }

          const powerKw =
            bandEnergyKwh * 3600 / seconds;

          // Unplausible Messwerte verwerfen.
          if (
            !Number.isFinite(powerKw) ||
            powerKw < 1 ||
            powerKw > 500
          ) {
            continue;
          }

          values.push(powerKw);
          break;
        }
      }

      const measured = median(values);

      const useMeasured =
        values.length >= MIN_SESSIONS &&
        measured != null;

      return {
        fromSoc,
        toSoc,
        powerKw: useMeasured
          ? measured
          : fallbackPower,
        sampleCount: values.length,
        source: useMeasured
          ? "measured"
          : "fallback",
      };
    },
  );
}

export function estimateChargingDuration(
  arrivalSoc: number,
  departureSoc: number,
  capacityKwh: number,
  stationPowerKw: number | null,
  curve: ChargingCurveBand[],
): ChargingDuration {
  if (
    !validSoc(arrivalSoc) ||
    !validSoc(departureSoc) ||
    departureSoc < arrivalSoc ||
    !validCapacity(capacityKwh)
  ) {
    throw new RangeError("Invalid charging input");
  }

  const stationLimit =
    stationPowerKw != null &&
    Number.isFinite(stationPowerKw) &&
    stationPowerKw > 0
      ? stationPowerKw
      : UNKNOWN_STATION_POWER_KW;

  let minutes = 0;
  let measuredEnergyKwh = 0;
  let fallbackEnergyKwh = 0;

  if (curve.length !== FALLBACK_POWER_KW.length) {
    throw new RangeError("Invalid charging curve");
  }

  for (const [index, band] of curve.entries()) {
    if (
      band.fromSoc !== index * 5 ||
      band.toSoc !== (index + 1) * 5 ||
      !Number.isFinite(band.powerKw) ||
      band.powerKw <= 0 ||
      (
        band.source !== "measured" &&
        band.source !== "fallback"
      )
    ) {
      throw new RangeError("Invalid charging band");
    }

    const overlap = Math.max(
      0,
      Math.min(departureSoc, band.toSoc) -
        Math.max(arrivalSoc, band.fromSoc),
    );

    if (overlap === 0) continue;

    const energyKwh =
      capacityKwh * overlap / 100;

    const effectivePowerKw = Math.min(
      band.powerKw,
      stationLimit,
    );

    minutes +=
      energyKwh / effectivePowerKw * 60;

    if (band.source === "measured") {
      measuredEnergyKwh += energyKwh;
    } else {
      fallbackEnergyKwh += energyKwh;
    }
  }

  return {
    minutes,
    measuredEnergyKwh,
    fallbackEnergyKwh,
  };
}
