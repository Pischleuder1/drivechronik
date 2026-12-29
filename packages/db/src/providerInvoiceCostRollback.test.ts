import { describe, expect, it } from "vitest";

import {
  planTeslaInvoiceCostRollback,
} from "./importRollback";

describe("provider invoice cost rollback", () => {
  it("restores an EnBW invoice cost as one tuple", () => {
    const before = {
      cost: "19.00",
      currency: "EUR",
      costSource: "auto",
    };
    const after = {
      cost: "20.54",
      currency: "EUR",
      costSource: "enbw_invoice",
    };

    const result = planTeslaInvoiceCostRollback(
      before,
      after,
      after,
    );

    expect(result.restore).toEqual({
      cost: "19.00",
      costSource: "auto",
    });
    expect(result.conflicts).toEqual([]);
  });

  it("protects a manually changed EnBW cost", () => {
    const after = {
      cost: "20.54",
      currency: "EUR",
      costSource: "enbw_invoice",
    };

    const result = planTeslaInvoiceCostRollback(
      {
        cost: null,
        currency: null,
        costSource: null,
      },
      after,
      {
        ...after,
        cost: "18.00",
        costSource: "manual",
      },
    );

    expect(result.restore).toEqual({});
    expect(result.conflicts).toContain("cost");
    expect(result.conflicts).toContain("costSource");
  });
});
