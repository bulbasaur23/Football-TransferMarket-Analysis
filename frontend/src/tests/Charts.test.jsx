// The three charts: their summary, drawing and table show the same numbers
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { expect, test, vi } from "vitest";
import App from "../App.jsx";
import { inForm, json, noAnswer, PREDICTION, SAKA, useBackend, withStatus } from "./backend.js";

const tab = (name) => screen.getByRole("tab", { name });
const slide = (name) => screen.getByRole("tabpanel", { name });
const rows = (name) => [...slide(name).querySelectorAll("tr")].map((row) => [...row.children].map((cell) => cell.textContent));
const drawn = () => [...document.querySelectorAll(".year-chart text")].map((text) => text.textContent);

async function openSlide(name, answer = PREDICTION, more = {}) {
  const backend = useBackend({ "/api/predict": json(answer), ...more });
  render(<StrictMode><App /></StrictMode>);
  const search = screen.getByRole("combobox", { name: "Find a player" });
  await waitFor(() => expect(search.disabled).toBe(false));
  await userEvent.type(search, "saka{Enter}");
  await screen.findByRole("heading", { level: 1, name: /predicted value/i });
  await userEvent.click(tab(name));
  return backend;
}
async function changeGoals() {
  await userEvent.click(tab("Stats"));
  const goals = inForm("textbox", "Goals");
  await userEvent.clear(goals);
  await userEvent.type(goals, "0.5{Enter}");
}

test("value over the year, with the recorded value of a labelled player", async () => {
  await openSlide("Value");
  expect(screen.getByRole("heading", { level: 2, name: "Value over the year" })).toBeTruthy();
  expect(slide("Value").textContent).toContain("The model expects €4.3m more than in mid-season.");
  expect(drawn()).toEqual(expect.arrayContaining(["€150m", "€130m", "Predicted", "€134.3m", "Transfermarkt", "€110m", "€0"]));
  expect(document.querySelector(".year-chart").getAttribute("aria-hidden")).toBe("true");
  expect(screen.getByText("Show the numbers")).toBeTruthy();
  expect(rows("Value")).toEqual([
    ["Last year", "€150m"], ["Mid-season", "€130m"], ["Predicted", "€134.3m"],
    ["Transfermarkt, 3 June 2026", "€110m"], ["Usual range", "€113.4m to €153.6m"],
  ]);
});

test("the dashed line ends at the prediction", async () => {
  await openSlide("Value");
  const at = (selector, name) => Number(document.querySelector(selector).getAttribute(name));
  expect(at(".expected", "y2")).toBe(at(".predicted-mark", "cy"));
  expect(at(".expected", "x2")).toBe(at(".predicted-mark", "cx"));
});

test("the usual range opens like a fan, and the area below the values reaches down to 0", async () => {
  await openSlide("Value");
  const corners = (selector) => document.querySelector(selector).getAttribute("points").split(" ").map((place) => place.split(",").map(Number));
  const [start, high, low] = corners(".range-fan");
  expect(start).toEqual([Number(document.querySelectorAll(".point")[1].getAttribute("cx")), Number(document.querySelectorAll(".point")[1].getAttribute("cy"))]);
  const predicted = Number(document.querySelector(".predicted-mark").getAttribute("cy"));
  expect(high[1]).toBeLessThan(predicted); // heights count from the top
  expect(low[1]).toBeGreaterThan(predicted);
  const zero = Number(document.querySelector(".year-chart .grid").getAttribute("y1"));
  expect(corners(".area").slice(-2).map(([, y]) => y)).toEqual([zero, zero]);
});

test("the drawing follows the size of its box", async () => {
  const size = { width: 900, height: 300 };
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => size.width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(() => size.height);
  const observers = [];
  vi.stubGlobal("ResizeObserver", class {
    constructor(measure) { this.measure = measure; }
    observe() { observers.push(this.measure); }
    disconnect() {}
  });
  await openSlide("Value");
  const box = () => document.querySelector(".year-chart").getAttribute("viewBox");
  expect(box()).toBe("0 0 900 300");
  Object.assign(size, { width: 324, height: 320 });
  act(() => observers.forEach((measure) => measure()));
  expect(box()).toBe("0 0 324 320");
  vi.restoreAllMocks();
});

test("a prediction that would look like the mid-season value gets more decimals", async () => {
  const inputs = { ...SAKA.inputs, mid_season_value_eur: 2000000 };
  const answer = withStatus("hypothetical", { predicted_value_eur: 2043303, fair_range_eur: { low: 1700000, high: 2400000 } });
  await openSlide("Value", answer, { "/api/players/3": json({ ...SAKA, inputs }) });
  expect(rows("Value").slice(1, 3)).toEqual([["Mid-season", "€2m"], ["Predicted", "€2.04m"]]);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("€2.04m");
});

test("after a change, the hidden recorded value no longer decides how many decimals there are", async () => {
  const comparison = { ...PREDICTION.comparison, recorded_value_eur: 134344000 };
  const answer = { ...PREDICTION, predicted_value_eur: 134324000, comparison };
  const backend = await openSlide("Value", answer);
  const amount = () => document.querySelector(".amount").textContent;
  expect(amount()).toBe("€134.32m"); // with one decimal, both would be €134.3m
  backend.change({ "/api/predict": noAnswer });
  await changeGoals();
  await userEvent.click(tab("Value"));
  expect(amount()).toBe("€134.3m");
});

test("a prediction close to the mid-season value says so, a lower one says less", async () => {
  const inputs = { ...SAKA.inputs, mid_season_value_eur: 134300000 };
  await openSlide("Value", PREDICTION, { "/api/players/3": json({ ...SAKA, inputs }) });
  expect(slide("Value").textContent).toContain("The model expects about the same as in mid-season.");
});

test.each(["hypothetical", "no_recorded_value"])("with the status %s, no recorded value is drawn or listed", async (status) => {
  await openSlide("Value", withStatus(status));
  expect(drawn()).not.toContain("Transfermarkt");
  expect(document.querySelectorAll(".year-chart .point")).toHaveLength(2);
  expect(rows("Value").map(([name]) => name)).toEqual(["Last year", "Mid-season", "Predicted", "Usual range"]);
});

test("a change takes the recorded value out of the chart at once, and the old chart keeps its own numbers", async () => {
  const backend = await openSlide("Value");
  backend.change({ "/api/predict": noAnswer });
  await userEvent.click(tab("Stats"));
  const box = inForm("textbox", "Value last year");
  await userEvent.clear(box);
  await userEvent.type(box, "90m{Enter}");
  await userEvent.click(tab("Value"));
  expect(drawn()).not.toContain("Transfermarkt");
  expect(document.body.innerHTML).not.toMatch(/€110m|3 June 2026/);
  expect(document.querySelectorAll(".year-chart .point")).toHaveLength(2);
  expect(rows("Value")[0]).toEqual(["Last year", "€150m"]);
  expect(document.querySelector(".year-chart").closest(".old")).toBeTruthy();
});

test("side by side: ranks of the player and the picked similar player", async () => {
  await openSlide("Similar");
  const text = slide("Similar").textContent;
  expect(text).toContain("Most alike on goals, least on fouls won.");
  expect(text).toContain("77 for goals means ahead of about 77% of wingers.");
  expect(text).toContain("More is not always better.");
  expect(rows("Similar")[0]).toEqual(["Stat", "Bukayo Saka", "Cole Palmer"]);
  expect(rows("Similar")[1]).toEqual(["Goals", "77 (0.28)", "79 (0.29)"]);
  expect(rows("Similar")).toHaveLength(9);
  const bars = [...document.querySelectorAll(".compare .pair")].map((pair) => pair.textContent);
  expect(bars[0]).toBe("77Goals79"); // the name stands in the middle
  expect(bars.map((bar) => bar.match(/\d+/g).join())).toEqual(["77,79", "71,60", "92,90", "91,74", "82,86", "88,4", "62,83", "39,20"]);
  expect(document.querySelector(".compare").getAttribute("aria-hidden")).toBe("true");
  const lengths = [...document.querySelectorAll(".compare .pair i")].map((bar) => bar.style.getPropertyValue("--rank"));
  expect(lengths.slice(0, 4)).toEqual(["0.77", "0.79", "0.71", "0.6"]);
  await userEvent.click(screen.getByRole("button", { name: /Bernardo Silva/ }));
  expect(rows("Similar")[0]).toEqual(["Stat", "Bukayo Saka", "Bernardo Silva"]);
  expect(rows("Similar")[6]).toEqual(["Fouls won", "88 (2.19)", "2 (1.57)"]);
});

test("changed stats are called your stats, not the player's", async () => {
  await openSlide("Similar", withStatus("hypothetical"));
  expect(rows("Similar")[0][1]).toBe("Your stats");
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Your stats look like Cole Palmer");
  expect(slide("Similar").textContent).not.toContain("Arsenal"); // these are nobody's stats
  await userEvent.click(tab("Why"));
  expect(slide("Why").textContent).toContain("For these stats, they add €111.1m compared with a typical winger.");
});

test("the example uses a stat above 0, and equal ranks have no most or least alike", async () => {
  const mine = PREDICTION.style_profile.stats.map((stat) => (stat.key === "goals_per_90" ? { ...stat, value: 0, percentile: 22 } : stat));
  const similar_players = PREDICTION.similar_players.map((player) => ({ ...player, stats: mine }));
  await openSlide("Similar", { ...PREDICTION, similar_players, style_profile: { pool_size: 417, stats: mine } });
  const text = slide("Similar").textContent;
  expect(text).toContain("71 for assists means ahead of about 71% of wingers.");
  expect(text).not.toContain("Most alike");
});

test("what moved the prediction: seven parts, longest first", async () => {
  await openSlide("Why");
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Earlier market values move this prediction most");
  expect(slide("Why").textContent).toContain("For Bukayo Saka, they add €111.1m compared with a typical winger.");
  expect(slide("Why").textContent).toContain("This shows how the model works, not what causes a real price.");
  // This must be seen without opening the table
  const always = screen.getByText(/The bars do not add up to the prediction/);
  expect(always.closest("details")).toBeNull();
  const parts = [
    ["Earlier market values", "+€111.1m"], ["Team points", "+€14.1m"], ["Playing time", "+€6.6m"], ["Attacking stats", "+€5.9m"],
    ["Age", "+€5.5m"], ["League", "−€0.7m"], ["Defending stats", "€0"],
  ];
  expect(rows("Why")).toEqual(parts);
  const bars = [...document.querySelectorAll(".parts > *")];
  expect(bars.map((bar) => [bar.children[0].textContent, bar.children[2].textContent])).toEqual(parts);
  expect(bars.map((bar) => bar.querySelector("i")?.className ?? "none")).toEqual(["up", "up", "up", "up", "up", "down", "none"]);
});

test("bars start at the middle line: up goes right, down goes left", async () => {
  const effects = { earlier_values: 60e6, age: -20e6, league: -6232 };
  const drivers = PREDICTION.drivers.map((driver) => ({ ...driver, effect_eur: effects[driver.key] ?? 0 }));
  await openSlide("Why", { ...PREDICTION, drivers });
  const [up, down, tiny] = document.querySelectorAll(".parts i");
  expect(up.parentElement.style.getPropertyValue("--zero")).toBe("25%");
  expect([up.style.insetInlineStart, up.style.inlineSize]).toEqual(["25%", "75%"]);
  expect([down.style.insetInlineEnd, down.style.inlineSize]).toEqual(["75%", "25%"]);
  expect([tiny.className, tiny.style.insetInlineEnd]).toEqual(["down", "75%"]);
});

test("when no part changes anything, no part is called the strongest", async () => {
  const drivers = PREDICTION.drivers.map((driver) => ({ ...driver, effect_eur: 0 }));
  await openSlide("Why", { ...PREDICTION, drivers });
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Nothing moves this prediction");
  expect(slide("Why").textContent).toContain("Each part counts the same as that of a typical winger.");
});

test("the part that lowers the value most can come first", async () => {
  const drivers = PREDICTION.drivers.map((driver) => (driver.key === "league" ? { ...driver, effect_eur: -200e6 } : driver));
  await openSlide("Why", { ...PREDICTION, drivers });
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("League moves this prediction most");
  expect(slide("Why").textContent).toContain("it takes off €200m compared with the middle of the five leagues.");
});

test("an opened table stays open on its own slide only", async () => {
  await openSlide("Similar");
  await userEvent.click(within(slide("Similar")).getByText("How the ranks work"));
  await waitFor(() => expect(slide("Similar").querySelector("details").open).toBe(true));
  await userEvent.click(tab("Why"));
  expect(slide("Why").querySelector("details").open).toBe(false);
  await userEvent.click(tab("Similar"));
  expect(slide("Similar").querySelector("details").open).toBe(true);
});

test("old charts are faded", async () => {
  const backend = await openSlide("Why");
  backend.change({ "/api/predict": noAnswer });
  await changeGoals();
  await userEvent.selectOptions(inForm("combobox", "Position"), "striker");
  await userEvent.click(tab("Similar"));
  expect(slide("Similar").textContent).toContain("ahead of about 77% of wingers"); // not of strikers
  await userEvent.click(tab("Why"));
  expect(slide("Why").textContent).toContain("compared with a typical winger");
  expect(document.querySelector(".parts").closest(".old")).toBeTruthy();
});
