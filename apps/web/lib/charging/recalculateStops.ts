export interface RecalculatedStop {
  arrivalSoc: number;
  departureSoc: number;
}

export function recalculateStops(
  drivingLegsM: number[],
  startSoc: number,
  capacityKwh: number,
  energyKwh: number,
  targetSoc: number,
): RecalculatedStop[] | null {
  if (
    drivingLegsM.length < 2 ||
    drivingLegsM.some(d => !Number.isFinite(d) || d <= 0) ||
    !Number.isFinite(startSoc) || startSoc <= 0 || startSoc > 100 ||
    !Number.isFinite(targetSoc) || targetSoc < 0 || targetSoc > 100 ||
    !Number.isFinite(capacityKwh) || capacityKwh <= 0 ||
    !Number.isFinite(energyKwh) || energyKwh < 0
  ) return null;

  const totalM = drivingLegsM.reduce((a, b) => a + b, 0);
  const consumption = energyKwh / capacityKwh * 100 / totalM;
  const stops: RecalculatedStop[] = [];
  let soc = startSoc;

  for (let i = 0; i < drivingLegsM.length; i++) {
    soc -= drivingLegsM[i]! * consumption;

    const reserve = i === drivingLegsM.length - 1
      ? targetSoc : i === 0 && startSoc < 10 ? 0 : 10;

    if (soc < reserve - 0.01 || soc <= 0) return null;
    if (i === drivingLegsM.length - 1) break;

    const nextReserve = i === drivingLegsM.length - 2
      ? targetSoc : 10;
    const required = drivingLegsM[i + 1]! * consumption + nextReserve;
    const departure = i === drivingLegsM.length - 2
      ? Math.max(soc, required)
      : Math.max(soc, 80, required);

    if (departure > 90 || departure - soc < 0.5) return null;

    stops.push({
      arrivalSoc: soc,
      departureSoc: departure,
    });
    soc = departure;
  }

  return stops;
}


export interface OptimizedStopRecalculation {
  stops: RecalculatedStop[];
  plannedArrivalSoc: number;
}

/**
 * Energiebilanz nach dem erneuten Strassenrouting.
 * Behaelt optimierte Ladeziele bei, soweit moeglich.
 *
 * Keine fest hinterlegte 80- oder 90-Prozent-Grenze.
 */
export function recalculateOptimizedStops(
  drivingLegsM: number[],
  plannedDepartureSocs: number[],
  startSoc: number,
  capacityKwh: number,
  energyKwh: number,
  targetSoc: number,
  maxDepartureSoc: number,
  minimumStopArrivalSoc = 10,
): OptimizedStopRecalculation | null {

  const validSoc = (value: number) =>
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 100;

  const EPS = 0.000001;

  if (
    drivingLegsM.length < 2 ||
    drivingLegsM.length !==
      plannedDepartureSocs.length + 1 ||
    drivingLegsM.some(
      d => !Number.isFinite(d) || d <= 0,
    ) ||
    !validSoc(startSoc) ||
    !validSoc(targetSoc) ||
    !validSoc(maxDepartureSoc) ||
    !validSoc(minimumStopArrivalSoc) ||
    maxDepartureSoc <= 0 ||
    !Number.isFinite(capacityKwh) ||
    capacityKwh <= 0 ||
    !Number.isFinite(energyKwh) ||
    energyKwh < 0 ||
    plannedDepartureSocs.some(
      soc => !validSoc(soc) ||
        soc > maxDepartureSoc + EPS,
    )
  ) {
    return null;
  }

  const totalM = drivingLegsM.reduce(
    (sum, distance) => sum + distance,
    0,
  );

  const socPerM =
    energyKwh / capacityKwh * 100 / totalM;

  const minimumChargeSoc =
    0.5 / capacityKwh * 100;

  const stops: RecalculatedStop[] = [];

  let soc = startSoc;

  for (let i = 0; i < drivingLegsM.length; i++) {

    soc -= drivingLegsM[i]! * socPerM;

    const lastLeg = i === drivingLegsM.length - 1;

    const reserve = lastLeg
      ? targetSoc
      : i === 0 && startSoc < minimumStopArrivalSoc
        ? 0
        : minimumStopArrivalSoc;

    if (soc <= 0 || soc < reserve - EPS) {
      return null;
    }

    if (lastLeg) {
      return {
        stops,
        plannedArrivalSoc: soc,
      };
    }

    const lastStop =
      i === drivingLegsM.length - 2;

    const nextReserve = lastStop
      ? targetSoc
      : minimumStopArrivalSoc;

    const required =
      drivingLegsM[i + 1]! *
      socPerM +
      nextReserve;

    const desired = lastStop
      ? required
      : Math.max(
          required,
          plannedDepartureSocs[i]!,
        );

    // Ein nicht mehr benoetigter Stopp erfordert
    // eine neue Routenauswahl statt Scheinladung.
    if (desired <= soc + EPS) return null;

    const departure = Math.max(
      desired,
      soc + minimumChargeSoc,
    );

    if (departure > maxDepartureSoc + EPS) {
      return null;
    }

    const boundedDeparture = Math.min(
      departure,
      maxDepartureSoc,
    );

    stops.push({
      arrivalSoc: soc,
      departureSoc: boundedDeparture,
    });

    soc = boundedDeparture;
  }

  return null;
}
