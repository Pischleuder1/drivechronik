import { describe, expect, it } from "vitest";

import {
  matchEnbwInvoiceCharge,
  type EnbwChargeCandidate,
} from "./enbwInvoiceMatch";

const invoice = {
  lineNumber: 1,
  eventDate: "2026-12-04",
  stationAddress: "Osnabrücker Straße",
  postalCode: "32312",
  city: "Lübbecke",
  chargerType: "dc" as const,
  energyKwh: 44.669,
  netAmount: 17.26,
  grossAmount: 20.54,
  startTime: "2026-12-04T15:48:05+01:00",
  endTime: "2026-12-04T16:31:47+01:00",
  durationSeconds: 2622,
  evseId: "test-evse",
  transactionId: "test-transaction",
  paymentMethod: "test",
};

function candidate(
  overrides: Partial<EnbwChargeCandidate> = {},
): EnbwChargeCandidate {
  return {
    id: 29979,
    startTime: new Date("2026-12-04T14:48:36Z"),
    endTime: new Date("2026-12-04T15:31:43Z"),
    chargerType: "dc",
    address: "Osnabrücker Straße, Lübbecke",
    placeName: null,
    energyUsedKwh: 45.16,
    ...overrides,
  };
}

describe("EnBW invoice charge matching", () => {
  it("matches the same location and close start/end times", () => {
    const result = matchEnbwInvoiceCharge(
      invoice,
      [candidate()],
    );

    expect(result.status).toBe("matched");
    expect(result.chargeSessionId).toBe(29979);
    expect(result.candidates[0]?.energyDifferenceKwh)
      .toBe(0.491);
  });

  it("does not require equal energy to identify the session", () => {
    const result = matchEnbwInvoiceCharge(
      invoice,
      [candidate({ energyUsedKwh: 46.5 })],
    );

    expect(result.status).toBe("matched");
  });

  it("leaves multiple plausible sessions ambiguous", () => {
    const result = matchEnbwInvoiceCharge(
      invoice,
      [
        candidate({ id: 29979 }),
        candidate({ id: 29980 }),
      ],
    );

    expect(result.status).toBe("ambiguous");
    expect(result.chargeSessionId).toBeNull();
  });

  it("rejects a different city", () => {
    const result = matchEnbwInvoiceCharge(
      invoice,
      [candidate({ address: "Bahnhofstraße, Herford" })],
    );

    expect(result.status).toBe("unmatched");
  });

  it("rejects a different charger type", () => {
    const result = matchEnbwInvoiceCharge(
      invoice,
      [candidate({ chargerType: "ac" })],
    );

    expect(result.status).toBe("unmatched");
  });

  it("rejects times outside the five minute window", () => {
    const result = matchEnbwInvoiceCharge(
      invoice,
      [
        candidate({
          startTime: new Date("2026-12-04T15:00:00Z"),
        }),
      ],
    );

    expect(result.status).toBe("unmatched");
  });

  it("rejects unfinished charging sessions", () => {
    const result = matchEnbwInvoiceCharge(
      invoice,
      [candidate({ endTime: null })],
    );

    expect(result.status).toBe("unmatched");
  });
});
