import { describe, expect, it } from "vitest";

import {
  assessTeslaInvoiceCandidate,
  findTeslaInvoiceMatch,
  isTeslaSupercharger,
  type InvoiceMatchInput,
  type TeslaInvoiceCandidate,
} from "./teslaInvoiceMatch";

const VIN = "XP7YGCFR0VB000001";

const invoice: InvoiceMatchInput = {
  vin: VIN,
  stationName: "Musterstadt, Germany",
  eventDate: "2026-12-01",
  energyKwh: 40,
};

function candidate(
  changes: Partial<TeslaInvoiceCandidate> = {},
): TeslaInvoiceCandidate {
  return {
    id: 1,
    vin: VIN,

    startTime: new Date("2026-12-01T10:00:00Z"),
    endTime: new Date("2026-12-01T10:25:00Z"),

    chargerType: "dc",
    chargerBrand: "Tesla",

    address: "Musterstadt Supercharger",
    placeName: null,

    energyUsedKwh: 40.1,
    energyAddedKwh: 37.5,

    ...changes,
  };
}

describe("Tesla invoice matching", () => {
  it("matches an ordinary charging invoice", () => {
    const result = findTeslaInvoiceMatch(
      invoice,
      [candidate()],
    );

    expect(result.status).toBe("matched");
    expect(result.chargeSessionId).toBe(1);
    expect(result.automaticMatch).toBe(true);
  });

  it("uses charger energy instead of battery energy", () => {
    const result = assessTeslaInvoiceCandidate(
      invoice,
      [candidate()][0]!,
    );

    expect(result.referenceEnergyKwh).toBe(40.1);
    expect(result.reason).toBe("full_energy");
  });

  it("recognizes partially billed charging", () => {
    const result = findTeslaInvoiceMatch(
      {
        ...invoice,
        energyKwh: 4,
      },
      [candidate()],
    );

    expect(result.status).toBe("partial_billing");
    expect(result.chargeSessionId).toBe(1);
    expect(result.automaticMatch).toBe(false);
  });

  it("never automatically assigns partial billing", () => {
    const result = findTeslaInvoiceMatch(
      { ...invoice, energyKwh: 15 },
      [candidate()],
    );

    expect(result.automaticMatch).toBe(false);
  });

  it("rejects a different vehicle", () => {
    const result = findTeslaInvoiceMatch(
      invoice,
      [candidate({ vin: "XP7YGCFR0VB000002" })],
    );

    expect(result.status).toBe("unmatched");
  });

  it("rejects a different charging station", () => {
    const result = findTeslaInvoiceMatch(
      invoice,
      [candidate({
        address: "Andere Stadt Supercharger",
      })],
    );

    expect(result.status).toBe("unmatched");
  });

  it("rejects a different charging date", () => {
    const result = findTeslaInvoiceMatch(
      invoice,
      [candidate({
        startTime: new Date("2026-12-03T10:00:00Z"),
        endTime: new Date("2026-12-03T10:25:00Z"),
      })],
    );

    expect(result.status).toBe("unmatched");
  });

  it("recognizes German local dates around midnight", () => {
    const result = findTeslaInvoiceMatch(
      invoice,
      [candidate({
        startTime: new Date("2026-11-30T23:10:00Z"),
        endTime: new Date("2026-11-30T23:30:00Z"),
      })],
    );

    expect(result.status).toBe("matched");
  });

  it("recognizes historical Supercharger address labels", () => {
    expect(
      isTeslaSupercharger(
        candidate({ chargerBrand: null }),
      ),
    ).toBe(true);
  });

  it("does not classify every DC charger as Tesla", () => {
    expect(
      isTeslaSupercharger(candidate({
        chargerBrand: null,
        address: "Musterstadt Schnellladestation",
      })),
    ).toBe(false);
  });

  it("rejects an explicitly different charger brand", () => {
    expect(
      isTeslaSupercharger(
        candidate({ chargerBrand: "Other" }),
      ),
    ).toBe(false);
  });

  it("rejects AC charging", () => {
    expect(
      isTeslaSupercharger(
        candidate({ chargerType: "ac" }),
      ),
    ).toBe(false);
  });

  it("requires review when billed energy exceeds recorded energy", () => {
    const result = findTeslaInvoiceMatch(
      invoice,
      [candidate({ energyUsedKwh: 10 })],
    );

    expect(result.status).toBe("review_required");
    expect(result.chargeSessionId).toBeNull();
  });

  it("requires review when only battery energy exists", () => {
    const result = findTeslaInvoiceMatch(
      invoice,
      [candidate({ energyUsedKwh: null })],
    );

    expect(result.status).toBe("review_required");
    expect(result.automaticMatch).toBe(false);
  });

  it("does not choose between multiple plausible sessions", () => {
    const result = findTeslaInvoiceMatch(
      invoice,
      [
        candidate({ id: 1 }),
        candidate({
          id: 2,
          energyUsedKwh: 50,
        }),
      ],
    );

    expect(result.status).toBe("ambiguous");
    expect(result.chargeSessionId).toBeNull();
  });

  it("rejects unfinished charging sessions", () => {
    const result = findTeslaInvoiceMatch(
      invoice,
      [candidate({ endTime: null })],
    );

    expect(result.status).toBe("unmatched");
  });
});
