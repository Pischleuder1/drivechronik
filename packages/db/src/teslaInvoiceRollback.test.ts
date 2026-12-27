import {
  describe,
  expect,
  it,
} from "vitest";

import {
  planTeslaInvoiceCostRollback,
} from "./importRollback.js";

const before = {
  cost: null,
  currency: null,
  costSource: null,
};

const after = {
  cost: "17.02",
  currency: "EUR",
  costSource: "tesla_invoice",
};

describe("atomic Tesla invoice cost rollback", () => {
  it("restores the previous cost tuple", () => {
    const result =
      planTeslaInvoiceCostRollback(
        before,
        after,
        after,
      );

    expect(result.restore).toEqual(before);
    expect(result.conflicts).toEqual([]);
  });

  it("restores previously estimated costs", () => {
    const estimated = {
      cost: "20.00",
      currency: "EUR",
      costSource: "auto",
    };

    const result =
      planTeslaInvoiceCostRollback(
        estimated,
        after,
        after,
      );

    expect(result.restore).toEqual({
      cost: "20.00",
      costSource: "auto",
    });
  });

  it("protects manually changed costs", () => {
    const result =
      planTeslaInvoiceCostRollback(
        before,
        after,
        {
          ...after,
          cost: "19.00",
          costSource: "manual",
        },
      );

    expect(result.restore).toEqual({});
    expect(result.conflicts.length)
      .toBeGreaterThan(0);
  });

  it("protects manual provenance even at same price", () => {
    const result =
      planTeslaInvoiceCostRollback(
        before,
        after,
        {
          ...after,
          costSource: "manual",
        },
      );

    expect(result.restore).toEqual({});
    expect(result.conflicts)
      .toContain("costSource");
  });

  it("protects a manually changed currency", () => {
    const result =
      planTeslaInvoiceCostRollback(
        before,
        after,
        {
          ...after,
          currency: "CHF",
        },
      );

    expect(result.restore).toEqual({});
    expect(result.conflicts)
      .toContain("currency");
  });

  it("recognises already restored costs", () => {
    const result =
      planTeslaInvoiceCostRollback(
        before,
        after,
        before,
      );

    expect(result.restore).toEqual({});
    expect(result.conflicts).toEqual([]);
    expect(result.alreadyRestored)
      .toHaveLength(3);
  });

  it("does not restore mixed cost states", () => {
    const result =
      planTeslaInvoiceCostRollback(
        before,
        after,
        {
          ...after,
          cost: null,
        },
      );

    expect(result.restore).toEqual({});
    expect(result.conflicts)
      .toContain("cost");
  });

  it("leaves unrelated notes untouched", () => {
    const result =
      planTeslaInvoiceCostRollback(
        before,
        after,
        {
          ...after,
          notes: "Later edited",
        },
      );

    expect(result.restore).toEqual(before);
    expect(result.restore)
      .not.toHaveProperty("notes");
  });

  it("rejects incomplete snapshots", () => {
    expect(() =>
      planTeslaInvoiceCostRollback(
        { cost: null },
        after,
        after,
      ),
    ).toThrow();
  });

  it("rejects unknown imported cost provenance", () => {
    expect(() =>
      planTeslaInvoiceCostRollback(
        before,
        {
          ...after,
          costSource: "manual",
        },
        after,
      ),
    ).toThrow();
  });
});
