
import { describe, expect, it } from "vitest";

import {
  isShortDrive,
  parseShortDriveLimit,
  partitionShortDrives,
  SHORT_DRIVE_LIMITS_METERS,
} from "./shortDriveFilter";

const endTime = new Date("2026-12-21T09:00:00Z");

const drive = (distanceKm: number | null) => ({
  distanceKm,
  endTime,
});

describe("short drive filter", () => {
  it("accepts all supported settings", () => {
    for (const limit of SHORT_DRIVE_LIMITS_METERS) {
      expect(parseShortDriveLimit(limit)).toBe(limit);
    }
  });

  it("rejects unsupported settings", () => {
    for (const value of [
      -1, 25, 201, 1000, null,
      undefined, "200", NaN, Infinity,
    ]) {
      expect(parseShortDriveLimit(value)).toBeNull();
    }
  });

  it("keeps all drives when disabled", () => {
    expect(isShortDrive(drive(0.037), 0)).toBe(false);
  });

  it("recognizes drives below 200 meters", () => {
    for (const km of [0, 0.037, 0.075, 0.103, 0.199]) {
      expect(isShortDrive(drive(km), 200)).toBe(true);
    }
  });

  it("keeps drives at the exact threshold", () => {
    expect(isShortDrive(drive(0.2), 200)).toBe(false);
  });

  it("keeps longer drives", () => {
    expect(isShortDrive(drive(0.333), 200)).toBe(false);
    expect(isShortDrive(drive(0.447), 200)).toBe(false);
  });

  it("keeps ongoing drives", () => {
    expect(isShortDrive({
      distanceKm: 0.05,
      endTime: null,
    }, 200)).toBe(false);
  });

  it("keeps invalid or unknown distances", () => {
    for (const km of [null, -0.01, NaN, Infinity]) {
      expect(isShortDrive(drive(km), 200)).toBe(false);
    }
  });

  it("is independent of drive classification", () => {
    const drives = [
      { ...drive(0.037), classification: "private" },
      { ...drive(0.075), classification: "commute" },
      { ...drive(0.103), classification: "business" },
    ];

    expect(
      partitionShortDrives(drives, 200).short,
    ).toEqual(drives);
  });

  it("preserves original drives and their total distance", () => {
    const drives = [
      { ...drive(0.037), id: 1 },
      { ...drive(10.2), id: 2 },
      { ...drive(0.075), id: 3 },
      { ...drive(5.5), id: 4 },
    ];

    const before = JSON.stringify(drives);

    const result = partitionShortDrives(drives, 200);

    expect(result.visible.map((d) => d.id))
      .toEqual([2, 4]);

    expect(result.short.map((d) => d.id))
      .toEqual([1, 3]);

    expect(JSON.stringify(drives)).toBe(before);

    const sum = (rows: typeof drives) =>
      rows.reduce((total, d) =>
        total + (d.distanceKm ?? 0), 0);

    expect(
      sum(result.visible) + sum(result.short),
    ).toBeCloseTo(sum(drives));
  });

});
