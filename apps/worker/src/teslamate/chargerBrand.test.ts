import { describe, expect, it, vi } from "vitest";

import type {
  TeslamateSql,
} from "./client.js";

import {
  fetchCompletedChargingProcessesSince,
  fetchInProgressChargingProcesses,
} from "./queries.js";

function makeSql(brand: string | null) {
  const unsafe = vi.fn(
    async (
      _query: string,
      _params: unknown[],
    ) => [
      {
        id: 1,
        charger_brand: brand,
        is_dc: true,
      },
    ],
  );

  const sql = {
    unsafe,
  } as unknown as TeslamateSql;

  return { sql, unsafe };
}

describe("TeslaMate charger manufacturer", () => {
  it("includes the manufacturer in completed charging queries", async () => {
    const { sql, unsafe } = makeSql("tesla");

    const result =
      await fetchCompletedChargingProcessesSince(
        sql,
        new Date("2026-01-01T00:00:00Z"),
      );

    expect(result[0]?.charger_brand).toBe("tesla");

    const query = unsafe.mock.calls[0]?.[0];

    expect(query).toContain("c.charger_brand");
    expect(query).toContain("fast_charger_brand");
    expect(query).toContain("fast_charger_present IS TRUE");
    expect(query).toContain("COUNT(DISTINCT b.brand)");
  });

  it("includes the manufacturer in current charging queries", async () => {
    const { sql, unsafe } = makeSql("tesla");

    const result =
      await fetchInProgressChargingProcesses(sql);

    expect(result[0]?.charger_brand).toBe("tesla");

    expect(
      unsafe.mock.calls[0]?.[0],
    ).toContain("c.charger_brand");
  });

  it("keeps unavailable manufacturer information nullable", async () => {
    const { sql } = makeSql(null);

    const result =
      await fetchInProgressChargingProcesses(sql);

    expect(result[0]?.charger_brand).toBeNull();
  });

  it("does not label mixed manufacturers as Tesla", async () => {
    const { sql, unsafe } = makeSql("mixed");

    const result =
      await fetchInProgressChargingProcesses(sql);

    expect(result[0]?.charger_brand).toBe("mixed");

    expect(
      unsafe.mock.calls[0]?.[0],
    ).toContain("ELSE 'mixed'");
  });
});
