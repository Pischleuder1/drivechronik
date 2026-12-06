import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();
});

function weatherResponse() {
  return {
    current: {
      temperature_2m: 4,
      apparent_temperature: 1,
      weather_code: 3,
      wind_speed_10m: 12,
    },
    daily: {
      temperature_2m_max: [6],
      temperature_2m_min: [-1],
    },
  };
}

describe("Startseiten-Wetter", () => {
  it("verwendet den 10-Minuten-Cache", async () => {
    vi.resetModules();

    const { getCurrentWeather } = await import("./weather.js");

    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => weatherResponse(),
    }));

    vi.stubGlobal("fetch", fetchMock);

    const first = await getCurrentWeather(49.5, 11.3);
    const second = await getCurrentWeather(49.5, 11.3);

    expect(first?.temperature).toBe(4);
    expect(second?.staleAsOf).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("sperrt nach HTTP 429 weitere Anfragen", async () => {
    vi.resetModules();

    const { getCurrentWeather } = await import("./weather.js");

    const fetchMock = vi.fn(async () => ({
      ok: false,
      status: 429,
    }));

    vi.stubGlobal("fetch", fetchMock);

    expect(await getCurrentWeather(49.5, 11.3)).toBeNull();
    expect(await getCurrentWeather(49.5, 11.3)).toBeNull();

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("kennzeichnet Ersatzwerte und verwirft sie nach 3 Stunden", async () => {
    vi.resetModules();

    let now = Date.parse("2026-12-06T12:00:00Z");
    vi.spyOn(Date, "now").mockImplementation(() => now);

    const { getCurrentWeather } = await import("./weather.js");

    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => weatherResponse(),
      })
      .mockResolvedValue({
        ok: false,
        status: 429,
      });

    vi.stubGlobal("fetch", fetchMock);

    const first = await getCurrentWeather(49.5, 11.3);
    expect(first?.staleAsOf).toBeUndefined();

    now += 11 * 60 * 1000;

    const stale = await getCurrentWeather(49.5, 11.3);
    expect(stale?.temperature).toBe(4);
    expect(stale?.staleAsOf).toBe(
      Date.parse("2026-12-06T12:00:00Z")
    );

    now += 3 * 60 * 60 * 1000;

    expect(await getCurrentWeather(49.5, 11.3)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
