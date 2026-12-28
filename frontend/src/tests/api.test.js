import { describe, expect, test, vi } from "vitest";
import { getOptions, getPlayer, getPlayers, longestWait, predict } from "../api.js";
import { failure, json, nothingThere, refused, useBackend } from "./backend.js";

test("each question goes to its own address", async () => {
  const fetch = useBackend({ "/api/players/7": json({ id: 7 }) });
  expect((await getOptions()).inputs).toHaveLength(17);
  expect((await getPlayers())[0].name).toBe("André Silva");
  expect(await getPlayer(7)).toEqual({ id: 7 });
  expect(fetch.mock.calls.map(([address]) => address)).toEqual(["/api/options", "/api/players", "/api/players/7"]);
});

test("a prediction sends the inputs and who was chosen", async () => {
  const fetch = useBackend({ "/api/predict": json({ predicted_value_eur: 5 }) });
  expect(await predict({ age: 24 }, 7, "Bukayo Saka")).toEqual({ predicted_value_eur: 5 });
  const [, sent] = fetch.mock.calls[0];
  expect(sent.method).toBe("POST");
  expect(sent.headers["Content-Type"]).toBe("application/json");
  expect(JSON.parse(sent.body)).toEqual({ inputs: { age: 24 }, player_id: 7, player_name: "Bukayo Saka" });
});

test("a prediction without a name says so", async () => {
  const fetch = useBackend({ "/api/predict": json({}) });
  await predict({ age: 24 });
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ inputs: { age: 24 }, player_id: null, player_name: null });
});

describe("when the backend isn't running", () => {
  test.each([
    ["nothing answers", refused],
    ["Vite answers for it", nothingThere],
    ["a web page comes back", () => Promise.resolve(new Response("<!doctype html>"))],
    ["another program answers", json({ detail: "Not Found" }, 404)],
    ["the answer is cut off", () => Promise.resolve(new Response('{"inputs": ['))],
  ])("%s", async (_, answer) => {
    useBackend({ "/api/options": answer });
    await expect(getOptions()).rejects.toMatchObject({ code: "backend_off" });
  });

  test("every question has a time limit", async () => {
    const fetch = useBackend();
    await getOptions();
    expect(fetch.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });

  test("the online website waits longer, because the free host is slow", () => {
    expect([longestWait(false), longestWait(true)]).toEqual([10_000, 30_000]);
  });

  test("it gives up after ten seconds", async () => {
    vi.useFakeTimers();
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      const stop = new AbortController();
      setTimeout(() => stop.abort(), ms);
      return stop.signal;
    });
    vi.stubGlobal("fetch", (_, { signal }) => new Promise((_, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason));
    }));
    const asked = expect(getOptions()).rejects.toMatchObject({ code: "backend_off" });
    await vi.advanceTimersByTimeAsync(10_000);
    await asked;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
});

test.each([
  ["a crash", 500, "server_error", {}],
  ["an unknown player", 404, "player_not_found", {}],
  ["a refused number", 422, "validation_error", { minutes: "Too many." }],
])("the backend's own message is kept for %s", async (_, status, code, fields) => {
  useBackend({ "/api/predict": failure(status, code, "What happened.", fields) });
  await expect(predict({})).rejects.toMatchObject({ code, message: "What happened.", fields });
});
