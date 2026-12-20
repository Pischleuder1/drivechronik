import "server-only";

import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
} from "drizzle-orm";

import {
  chargePoints,
  chargeSessions,
} from "@drivechronik/db";

import { db } from "../db";

import {
  buildVehicleChargingProfile,
  type VehicleChargingProfile,
} from "./chargingProfile";

const MAX_HISTORY_SESSIONS = 50;

/**
 * Liest abgeschlossene DC-Ladevorgaenge des
 * ausgewaehlten Fahrzeugs.
 *
 * Keine Schreibzugriffe.
 * Keine externen API-Abfragen.
 */
export async function loadVehicleChargingCurve(
  vehicleId: number,
  capacityKwh: number,
): Promise<VehicleChargingProfile> {

  if (
    !Number.isInteger(vehicleId) ||
    vehicleId <= 0 ||
    !Number.isFinite(capacityKwh) ||
    capacityKwh <= 0
  ) {
    throw new RangeError(
      "Invalid vehicle charging profile input",
    );
  }

  try {
    const sessions = await db
      .select({
        id: chargeSessions.id,
      })
      .from(chargeSessions)
      .where(
        and(
          eq(chargeSessions.vehicleId, vehicleId),
          eq(chargeSessions.chargerType, "dc"),
          isNotNull(chargeSessions.endTime),
        ),
      )
      .orderBy(
        desc(chargeSessions.startTime),
      )
      .limit(MAX_HISTORY_SESSIONS);

    const sessionIds = sessions.map(
      session => session.id,
    );

    if (sessionIds.length === 0) {
      return buildVehicleChargingProfile(
        [],
        [],
        capacityKwh,
      );
    }

    const rows = await db
      .select({
        chargeSessionId:
          chargePoints.chargeSessionId,
        ts: chargePoints.ts,
        soc: chargePoints.soc,
        powerKw: chargePoints.powerKw,
        outsideTemp: chargePoints.outsideTemp,
      })
      .from(chargePoints)
      .where(
        inArray(
          chargePoints.chargeSessionId,
          sessionIds,
        ),
      )
      .orderBy(
        asc(chargePoints.chargeSessionId),
        asc(chargePoints.ts),
      );

    return buildVehicleChargingProfile(
      sessionIds,
      rows,
      capacityKwh,
    );

  } catch {
    // Der Planer muss auch ohne Ladehistorie
    // oder bei einem Lesefehler funktionieren.
    console.warn(
      "[planner] Charging history unavailable; using fallback",
    );

    return buildVehicleChargingProfile(
      [],
      [],
      capacityKwh,
      "unavailable",
    );
  }
}
