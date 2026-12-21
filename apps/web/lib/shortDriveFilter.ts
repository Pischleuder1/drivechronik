
export const SHORT_DRIVE_LIMITS_METERS = [
  0, 50, 100, 200, 500,
] as const;

export type ShortDriveLimitMeters =
  (typeof SHORT_DRIVE_LIMITS_METERS)[number];

export const DEFAULT_SHORT_DRIVE_LIMIT_METERS:
  ShortDriveLimitMeters = 0;

export function parseShortDriveLimit(
  value: unknown,
): ShortDriveLimitMeters | null {
  if (
    typeof value !== "number" ||
    !SHORT_DRIVE_LIMITS_METERS.some(
      (limit) => limit === value,
    )
  ) {
    return null;
  }

  return value as ShortDriveLimitMeters;
}

export interface ShortDriveCandidate {
  distanceKm: number | null;
  endTime: Date | null;
}

export function isShortDrive(
  drive: ShortDriveCandidate,
  minimumMeters: ShortDriveLimitMeters,
): boolean {
  if (
    minimumMeters === 0 ||
    parseShortDriveLimit(minimumMeters) === null ||
    drive.endTime === null ||
    drive.distanceKm === null ||
    !Number.isFinite(drive.distanceKm) ||
    drive.distanceKm < 0
  ) {
    return false;
  }

  return drive.distanceKm < minimumMeters / 1000;
}

export function partitionShortDrives<
  T extends ShortDriveCandidate,
>(
  drives: readonly T[],
  minimumMeters: ShortDriveLimitMeters,
): { visible: T[]; short: T[] } {
  const visible: T[] = [];
  const short: T[] = [];

  for (const drive of drives) {
    if (isShortDrive(drive, minimumMeters)) {
      short.push(drive);
    } else {
      visible.push(drive);
    }
  }

  return { visible, short };
}
