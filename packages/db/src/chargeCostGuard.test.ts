import {
  describe,
  expect,
  it,
} from "vitest";

import {
  PgDialect,
} from "drizzle-orm/pg-core";

import {
  autoChargeCostWriteGuard,
} from "./chargeCostGuard.js";

const dialect = new PgDialect();

describe("automatic charging cost write guard", () => {
  it("allows only auto source for recalculation", () => {
    const query = dialect.sqlToQuery(
      autoChargeCostWriteGuard(false)!,
    );

    expect(query.params).toEqual(["auto"]);

    expect(query.sql)
      .toContain('"cost_source"');

    expect(query.sql)
      .not.toContain("is null");
  });

  it("allows initial population of empty costs", () => {
    const query = dialect.sqlToQuery(
      autoChargeCostWriteGuard(true)!,
    );

    expect(query.params).toEqual(["auto"]);

    expect(query.sql)
      .toContain('"cost" is null');

    expect(query.sql)
      .toContain('"cost_source" is null');

    expect(query.sql.toLowerCase())
      .toContain(" or ");
  });

  it("never explicitly permits protected sources", () => {
    for (const allowEmpty of [true, false]) {
      const query = dialect.sqlToQuery(
        autoChargeCostWriteGuard(allowEmpty)!,
      );

      expect(query.params)
        .not.toContain("manual");

      expect(query.params)
        .not.toContain("synced");

      expect(query.params)
        .not.toContain("tesla_invoice");
    }
  });
});
