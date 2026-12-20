import {
  estimateChargingDuration,
  type ChargingCurveBand,
} from "./chargingCurve";

import type {
  ChargingSite,
  PlannedChargingStop,
} from "./types";

export type ChargingStrategy =
  | "fastest"
  | "fewest-stops"
  | "custom";

export interface ChargingCandidate {
  site: ChargingSite;

  // Gesamtdistanz entlang der Route.
  routeDistanceKm: number;

  // Fahrdistanz ohne Faehren.
  drivingDistanceKm: number;

  // Geschaetzte Entfernung von der Route.
  offRouteDistanceKm: number;
}

export interface ChargingOptimizerInput {
  startSoc: number;
  targetArrivalSoc: number;
  minimumStopArrivalSoc: number;

  capacityKwh: number;
  drivingDistanceKm: number;
  energyKwh: number;

  strategy: ChargingStrategy;
  maxDepartureSoc?: number;

  curve: ChargingCurveBand[];

  allowedFirstStopIds?: string[];
  stopOverheadMinutes?: number;
}

export interface ChargingOptimizerResult {
  complete: boolean;
  stops: PlannedChargingStop[];
  plannedArrivalSoc: number | null;
  estimatedExtraMinutes: number | null;
}

interface Score {
  cost: number;
  count: number;
}

interface Label extends Score {
  stop: PlannedChargingStop;
  previous: Label | null;
}

interface Arrival extends Score {
  soc: number;
  previous: Label | null;
}

const EPS = 0.000001;
const MIN_CHARGE_KWH = 0.5;

function siteKey(site: ChargingSite): string {
  return `${site.network}:${site.id}`;
}

function better(
  a: Score,
  b: Score | null,
  strategy: ChargingStrategy,
): boolean {
  if (!b) return true;

  if (
    strategy === "fewest-stops" &&
    a.count !== b.count
  ) {
    return a.count < b.count;
  }

  if (Math.abs(a.cost - b.cost) > EPS) {
    return a.cost < b.cost;
  }

  return a.count < b.count;
}

function validSoc(value: number): boolean {
  return Number.isFinite(value) &&
    value >= 0 &&
    value <= 100;
}

function incomplete(): ChargingOptimizerResult {
  return {
    complete: false,
    stops: [],
    plannedArrivalSoc: null,
    estimatedExtraMinutes: null,
  };
}

export function optimizeChargingStops(
  candidates: ChargingCandidate[],
  input: ChargingOptimizerInput,
): ChargingOptimizerResult {

  const maxSoc = input.maxDepartureSoc ?? 100;
  const overhead = input.stopOverheadMinutes ?? 5;

  if (
    !validSoc(input.startSoc) ||
    !validSoc(input.targetArrivalSoc) ||
    !validSoc(input.minimumStopArrivalSoc) ||
    !validSoc(maxSoc) ||
    maxSoc <= 0 ||
    !Number.isFinite(overhead) ||
    overhead < 0 ||
    !Number.isFinite(input.capacityKwh) ||
    input.capacityKwh <= 0 ||
    !Number.isFinite(input.drivingDistanceKm) ||
    input.drivingDistanceKm <= 0 ||
    !Number.isFinite(input.energyKwh) ||
    input.energyKwh < 0
  ) {
    return incomplete();
  }

  const socPerKm =
    input.energyKwh /
    input.capacityKwh *
    100 /
    input.drivingDistanceKm;

  const directArrival =
    input.startSoc -
    input.drivingDistanceKm * socPerKm;

  if (directArrival >= input.targetArrivalSoc - EPS) {
    return {
      complete: true,
      stops: [],
      plannedArrivalSoc: directArrival,
      estimatedExtraMinutes: 0,
    };
  }

  const nodes = candidates
    .filter(candidate =>
      Number.isFinite(candidate.drivingDistanceKm) &&
      candidate.drivingDistanceKm > 0 &&
      candidate.drivingDistanceKm < input.drivingDistanceKm &&
      Number.isFinite(candidate.routeDistanceKm) &&
      candidate.routeDistanceKm > 0 &&
      Number.isFinite(candidate.offRouteDistanceKm) &&
      candidate.offRouteDistanceKm >= 0,
    )
    .sort(
      (a, b) => a.drivingDistanceKm - b.drivingDistanceKm,
    );

  const labels: Label[][] = nodes.map(() => []);

  let bestFinal: Label | null = null;
  let bestArrivalSoc: number | null = null;

  const minimumChargeSoc =
    MIN_CHARGE_KWH / input.capacityKwh * 100;

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]!;

    // Ladezeit an dieser konkreten Ladestation
    // vorberechnen. Zwischen Bandgrenzen linear.
    const cumulative: number[] = [0];

    for (let soc = 5; soc <= 100; soc += 5) {
      cumulative.push(
        estimateChargingDuration(
          0,
          soc,
          input.capacityKwh,
          node.site.powerKw,
          input.curve,
        ).minutes,
      );
    }

    function timeAt(soc: number): number {
      const index = Math.min(
        19,
        Math.floor(soc / 5),
      );

      const fraction = (soc - index * 5) / 5;

      return cumulative[index]! +
        fraction *
        (
          cumulative[index + 1]! -
          cumulative[index]!
        );
    }

    const arrivals: Arrival[] = [];

    function addArrival(
      soc: number,
      previous: Label | null,
      reserve: number,
    ): void {

      if (
        soc <= 0 ||
        soc < reserve - EPS ||
        soc > maxSoc - minimumChargeSoc + EPS
      ) {
        return;
      }

      arrivals.push({
        soc,
        previous,
        // Fuer feste Abfahrts-SoC ist die restliche
        // Ladezeit additiv. Dadurch koennen wir
        // die beste Ankunft effizient bestimmen.
        cost: (previous?.cost ?? 0) - timeAt(soc),
        count: previous?.count ?? 0,
      });
    }

    const allowedAsFirst =
      input.allowedFirstStopIds === undefined ||
      input.allowedFirstStopIds.includes(
        siteKey(node.site),
      );

    if (allowedAsFirst) {
      const arrivalFromStart =
        input.startSoc -
        node.drivingDistanceKm * socPerKm;

      const reserve =
        input.startSoc < input.minimumStopArrivalSoc
          ? 0
          : input.minimumStopArrivalSoc;

      addArrival(
        arrivalFromStart,
        null,
        reserve,
      );
    }

    for (let j = 0; j < i; j++) {
      const previousNode = nodes[j]!;

      const distance =
        node.drivingDistanceKm -
        previousNode.drivingDistanceKm;

      if (distance <= EPS) continue;

      const requiredSoc = distance * socPerKm;

      if (
        requiredSoc +
        input.minimumStopArrivalSoc >
        maxSoc + EPS
      ) {
        continue;
      }

      for (const previous of labels[j]!) {
        addArrival(
          previous.stop.departureSoc - requiredSoc,
          previous,
          input.minimumStopArrivalSoc,
        );
      }
    }

    if (arrivals.length === 0) continue;

    // Abfahrtsvarianten im 5-Prozent-Raster.
    const departureLevels = new Set<number>();

    for (let soc = 5; soc <= maxSoc; soc += 5) {
      departureLevels.add(soc);
    }

    departureLevels.add(maxSoc);

    const remainingDrivingKm =
      input.drivingDistanceKm -
      node.drivingDistanceKm;

    const requiredForDestination =
      input.targetArrivalSoc +
      remainingDrivingKm * socPerKm;

    // Fuer den letzten Stopp auch den exakten
    // Energiebedarf aufnehmen, statt aufzurunden.
    if (
      requiredForDestination > 0 &&
      requiredForDestination <= maxSoc + EPS
    ) {
      departureLevels.add(
        Math.min(maxSoc, requiredForDestination),
      );
    }

    const levels = [...departureLevels].sort(
      (a, b) => a - b,
    );

    arrivals.sort((a, b) => a.soc - b.soc);

    let best: Arrival | null = null;
    let cursor = 0;

    // Konservative Modellannahme:
    // Hin- und Rueckweg zur Station mit 30 km/h.
    const detourMinutes =
      node.offRouteDistanceKm * 4;

    for (const departureSoc of levels) {
      while (
        cursor < arrivals.length &&
        arrivals[cursor]!.soc <=
          departureSoc - minimumChargeSoc + EPS
      ) {
        const candidate = arrivals[cursor++]!;

        if (better(candidate, best, input.strategy)) {
          best = candidate;
        }
      }

      if (!best) continue;

      const chargingMinutes =
        timeAt(departureSoc) -
        timeAt(best.soc);

      const energyAddedKwh =
        (departureSoc - best.soc) *
        input.capacityKwh / 100;

      const stop: PlannedChargingStop = {
        site: node.site,
        routeDistanceKm: node.routeDistanceKm,
        arrivalSoc: best.soc,
        departureSoc,
        energyAddedKwh,
        chargingMinutes: Math.ceil(chargingMinutes),
        estimatedCostEur:
          node.site.pricePerKwhEur != null
            ? energyAddedKwh *
              node.site.pricePerKwhEur
            : null,
      };

      const label: Label = {
        stop,
        previous: best.previous,
        count: best.count + 1,
        cost:
          best.cost +
          timeAt(departureSoc) +
          overhead +
          detourMinutes,
      };

      labels[i]!.push(label);

      const destinationSoc =
        departureSoc -
        remainingDrivingKm * socPerKm;

      if (
        destinationSoc >=
          input.targetArrivalSoc - EPS &&
        better(label, bestFinal, input.strategy)
      ) {
        bestFinal = label;
        bestArrivalSoc = destinationSoc;
      }
    }
  }

  if (!bestFinal) return incomplete();

  const stops: PlannedChargingStop[] = [];

  let current: Label | null = bestFinal;

  while (current) {
    stops.push(current.stop);
    current = current.previous;
  }

  stops.reverse();

  return {
    complete: true,
    stops,
    plannedArrivalSoc: bestArrivalSoc,
    estimatedExtraMinutes: bestFinal.cost,
  };
}
