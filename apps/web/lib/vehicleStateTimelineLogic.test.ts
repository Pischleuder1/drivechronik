import { describe, expect, it } from "vitest";

import {
  normalizeStatusIntervals,
  observedStatusEnd,
  summarizeVehicleStatus,
  formatStatusPercent,
  sumStatusDurations,
} from "./vehicleStateTimelineLogic";

function interval(
  kind: "asleep" | "online" | "offline" | "driving" | "charging",
  startHour: number,
  endHour: number,
) {
  return {
    kind,
    startTime: new Date(
      Date.UTC(2026, 8, 15, startHour),
    ),
    endTime: new Date(
      Date.UTC(2026, 8, 15, endHour),
    ),
  };
}

const dayStart = new Date(Date.UTC(2026, 8, 15, 0));
const dayEnd = new Date(Date.UTC(2026, 8, 16, 0));

describe("vehicle state timeline logic", () => {
  it("keeps a simple state interval", () => {
    const result = normalizeStatusIntervals(
      [interval("asleep", 0, 6)],
      dayStart,
      dayEnd,
    );

    expect(result).toHaveLength(1);
    expect(result[0]?.kind).toBe("asleep");
  });

  it("lets driving override an overlapping online state", () => {
    const result = normalizeStatusIntervals(
      [
        interval("online", 6, 9),
        interval("driving", 7, 8),
      ],
      dayStart,
      dayEnd,
    );

    expect(result.map((row) => row.kind)).toEqual([
      "online",
      "driving",
      "online",
    ]);
  });

  it("lets charging override other vehicle states", () => {
    const result = normalizeStatusIntervals(
      [
        interval("online", 10, 13),
        interval("charging", 11, 12),
      ],
      dayStart,
      dayEnd,
    );

    expect(result.map((row) => row.kind)).toEqual([
      "online",
      "charging",
      "online",
    ]);
  });

  it("calculates durations after normalization", () => {
    const result = normalizeStatusIntervals(
      [
        interval("asleep", 0, 6),
        interval("online", 6, 8),
        interval("driving", 7, 8),
      ],
      dayStart,
      dayEnd,
    );

    const totals = sumStatusDurations(result);

    expect(totals.asleep).toBe(6 * 3600);
    expect(totals.online).toBe(1 * 3600);
    expect(totals.driving).toBe(1 * 3600);
  });
});

describe("sleep and offline reporting", () => {
  it("keeps offline separate from confirmed sleep", () => {
    const totals = {
      asleep: 1260,
      offline: 1838390,
      online: 692107,
      driving: 0,
      charging: 0,
    };

    const result = summarizeVehicleStatus(
      totals,
      2531757,
    );

    expect(result.sleepSharePercent)
      .toBeCloseTo(0.05, 2);

    expect(result.sleepOfflineSharePercent)
      .toBeCloseTo(72.66, 2);
  });

  it("does not count future hours as offline", () => {
    const now = new Date(
      Date.UTC(2026, 8, 15, 7),
    );

    const segments = normalizeStatusIntervals(
      [interval("offline", 0, 24)],
      dayStart,
      observedStatusEnd(dayEnd, now),
    );

    const totals = sumStatusDurations(segments);

    expect(totals.offline).toBe(7 * 3600);

    const summary = summarizeVehicleStatus(
      totals,
      7 * 3600,
    );

    expect(summary.coveragePercent).toBe(100);
    expect(summary.sleepSharePercent).toBe(0);
    expect(summary.sleepOfflineSharePercent).toBe(100);
  });

  it("preserves completed calendar days", () => {
    const later = new Date(
      Date.UTC(2026, 8, 17, 12),
    );

    expect(observedStatusEnd(dayEnd, later))
      .toEqual(dayEnd);
  });

  it("excludes driving and charging from the combined share", () => {
    const result = summarizeVehicleStatus(
      {
        asleep: 10,
        offline: 40,
        online: 20,
        driving: 20,
        charging: 10,
      },
      100,
    );

    expect(result.sleepSharePercent).toBe(10);
    expect(result.sleepOfflineSharePercent).toBe(50);
  });

  it("handles incomplete coverage", () => {
    const result = summarizeVehicleStatus(
      {
        asleep: 0,
        offline: 50,
        online: 0,
        driving: 0,
        charging: 0,
      },
      100,
    );

    expect(result.coveragePercent).toBe(50);
  });

  it("handles missing state data", () => {
    const result = summarizeVehicleStatus(
      {
        asleep: 0,
        offline: 0,
        online: 0,
        driving: 0,
        charging: 0,
      },
      100,
    );

    expect(result.sleepSharePercent).toBeNull();

    expect(result.sleepOfflineSharePercent)
      .toBeNull();

    expect(result.coveragePercent).toBe(0);
  });

  it("formats small percentages in German and English", () => {
    expect(formatStatusPercent(0.05, "de-DE"))
      .toContain("0,05");

    expect(formatStatusPercent(0.05, "en-US"))
      .toContain("0.05");

    expect(formatStatusPercent(null, "de-DE"))
      .toBe("—");
  });
});
