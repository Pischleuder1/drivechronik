import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./state.js", () => ({
  recordSyncRun: vi.fn(async () => undefined),
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();
});

function mockDb(pointCount: number) {
  const points = Array.from({ length: pointCount }, (_, index) => ({
    id: index + 1,
    lat: 49.4,
    lon: 11.2,
  }));

  const limit = vi.fn(async (count: number) => points.slice(0, count));
  const query = {
    from: () => ({
      innerJoin: () => ({
        where: () => ({
          orderBy: () => ({ limit }),
        }),
      }),
    }),
  };

  const update = vi.fn(() => ({
    set: () => ({
      where: async () => undefined,
    }),
  }));

  return {
    db: {
      select: () => query,
      update,
    },
    limit,
    update,
  };
}

describe("Elevation-Anfragebegrenzung", () => {
  it("begrenzt auch konfigurierte 500 Punkte auf 100", async () => {
    vi.resetModules();
    const { syncElevations } = await import("./elevation.js");
    const { db, limit } = mockDb(500);

    const fetchMock = vi.fn(async (url: URL) => {
      const count = url.searchParams.get("latitude")!.split(",").length;
      return {
        ok: true,
        json: async () => ({
          elevation: Array(count).fill(400),
        }),
      };
    });

    vi.stubGlobal("fetch", fetchMock);

    const result = await syncElevations(
      db as unknown as Parameters<typeof syncElevations>[0],
      500,
    );

    expect(limit).toHaveBeenCalledWith(100);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.pointsFilled).toBe(100);
  });

  it("hält mindestens 30 Minuten Abstand ein", async () => {
    vi.resetModules();
    const { syncElevations } = await import("./elevation.js");
    const { db } = mockDb(1);

    let now = Date.parse("2026-12-06T12:00:00Z");
    vi.spyOn(Date, "now").mockImplementation(() => now);

    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ elevation: [400] }),
    }));

    vi.stubGlobal("fetch", fetchMock);

    const database =
      db as unknown as Parameters<typeof syncElevations>[0];

    await syncElevations(database);
    now += 29 * 60 * 1000;
    await syncElevations(database);

    expect(fetchMock).toHaveBeenCalledTimes(1);

    now += 60 * 1000;
    await syncElevations(database);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("führt nach HTTP 429 keine sofortigen Folgeabfragen aus", async () => {
    vi.resetModules();
    const { syncElevations } = await import("./elevation.js");
    const { db } = mockDb(1);

    let now = Date.parse("2026-12-06T12:00:00Z");
    vi.spyOn(Date, "now").mockImplementation(() => now);

    const fetchMock = vi.fn(async () => ({ ok: false, status: 429 }));
    vi.stubGlobal("fetch", fetchMock);

    const database =
      db as unknown as Parameters<typeof syncElevations>[0];

    await syncElevations(database);
    now += 15 * 60 * 1000;
    await syncElevations(database);

    expect(fetchMock).toHaveBeenCalledTimes(1);

    now += 15 * 60 * 1000;
    await syncElevations(database);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
