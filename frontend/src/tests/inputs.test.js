import { expect, test } from "vitest";
import { describeInputs, firstClash, fromPosition, keyTarget, nearestPossible, readNumber, toPosition } from "../inputs.js";
import { SAKA } from "./backend.js";
import answer from "./options.json";

const options = describeInputs(answer.inputs);
const nearest = (key, wanted, inputs = {}) => nearestPossible(key, wanted, options, inputs);

test("matches start at ten, because 900 minutes need ten matches", () => {
  expect(options.matches.min).toBe(10);
  expect(nearest("matches", 3)).toEqual({ value: 10, reason: "900 minutes need at least 10 matches." });
});

test("a possible number stays as it is, with two decimals at most", () => {
  expect(nearest("goals_per_90", 0.284)).toEqual({ value: 0.28, reason: "" });
  expect(nearest("age", 24.6)).toEqual({ value: 25, reason: "" });
  expect(nearest("starts", -0.4)).toEqual({ value: 0, reason: "" }); // not "-0"
  expect(nearest("goals_per_90", 0)).toEqual({ value: 0, reason: "" });
  expect(nearest("previous_value_eur", 1_234_567)).toEqual({ value: 1_235_000, reason: "" });
  expect(nearest("league", "serie_a")).toEqual({ value: "serie_a", reason: "" });
});

test("a number outside the slider moves to its end", () => {
  expect(nearest("age", 99)).toEqual({ value: 43, reason: "The highest possible is 43." });
  expect(nearest("age", -24)).toEqual({ value: 16, reason: "The lowest possible is 16." });
  expect(nearest("previous_value_eur", 5e8)).toEqual({ value: 2e8, reason: "The highest possible is €200m." });
  expect(nearest("mid_season_value_eur", 0)).toEqual({ value: 25_000, reason: "The lowest possible is €25k." });
});

test.each([
  ["goals_per_90", 1.5, { shots_on_target_per_90: 1.09, shots_per_90: 2.81 }, 1.09, "Goals can't be higher than shots on target (1.09)."],
  ["goals_per_90", 1.5, { shots_per_90: 0.5 }, 0.5, "Goals can't be higher than shots (0.50)."],
  ["shots_on_target_per_90", 0.1, { goals_per_90: 0.28 }, 0.28, "Shots on target can't be lower than goals (0.28)."],
  ["shots_on_target_per_90", 3, { shots_per_90: 2.81 }, 2.81, "Shots on target can't be higher than shots (2.81)."],
  ["shots_per_90", 0.1, { goals_per_90: 0.28 }, 0.28, "Shots can't be lower than goals (0.28)."],
  ["shots_per_90", 0.1, { goals_per_90: 0.28, shots_on_target_per_90: 1.09 }, 1.09, "Shots can't be lower than shots on target (1.09)."],
  ["starts", 35, { matches: 31 }, 31, "Starts can't be higher than matches (31)."],
  ["matches", 20, { starts: 26 }, 26, "Matches can't be lower than starts (26)."],
  ["matches", 20, { starts: 12, minutes: 2210 }, 25, "2,210 minutes need at least 25 matches."],
  ["minutes", 3000, { matches: 31 }, 2790, "31 matches allow at most 2,790 minutes."],
  ["minutes", 3300, { matches: 38, league: "ligue_1" }, 3060, "This league has 34 matches, so minutes can't be higher than 3,060."],
])("%s of %s next to %o becomes %s", (key, wanted, inputs, value, reason) => {
  expect(nearest(key, wanted, inputs)).toEqual({ value, reason });
});

test("a new league can make the minutes too high", () => {
  const inputs = { ...SAKA.inputs, matches: 38, minutes: 3300 };
  expect(firstClash(options, SAKA.inputs)).toBeNull();
  expect(firstClash(options, inputs)).toBeNull();
  expect(firstClash(options, { ...inputs, league: "bundesliga" }))
    .toEqual({ key: "minutes", text: "This league has 34 matches, so minutes can't be higher than 3,060." });
  expect(firstClash(options, {})).toBeNull();
});

test("a slider goes from 0 to 1, and small market values get more room", () => {
  expect(toPosition(options.goals_per_90, 0.8)).toBeCloseTo(0.5);
  expect(toPosition(options.age, 16)).toBe(0);
  expect(toPosition(options.previous_value_eur, 2e8)).toBe(1);
  expect(toPosition(options.previous_value_eur, 25e6)).toBeCloseTo(0.5, 2);
  expect(toPosition(options.matches, 1)).toBe(0); // never outside the slider
  expect(fromPosition(options.previous_value_eur, 0)).toBe(25_000);
  expect(fromPosition(options.previous_value_eur, 1)).toBe(2e8);
  expect(fromPosition(options.previous_value_eur, 0.5) % 500_000).toBe(0); // round amounts only
  for (const value of [25_000, 725_000, 4_500_000, 30_000_000, 150_000_000]) {
    expect(fromPosition(options.previous_value_eur, toPosition(options.previous_value_eur, value))).toBe(value);
  }
});

test("keys move a slider by one step, by ten, or to its ends", () => {
  const goals = options.goals_per_90;
  expect(keyTarget(goals, 0.28, "ArrowRight")).toBeCloseTo(0.29);
  expect(keyTarget(goals, 0.28, "ArrowUp")).toBeCloseTo(0.29);
  expect(keyTarget(goals, 0.28, "ArrowLeft")).toBeCloseTo(0.27);
  expect(keyTarget(goals, 0.28, "PageDown")).toBeCloseTo(0.18);
  expect(keyTarget(goals, 0.28, "Home")).toBe(0);
  expect(keyTarget(goals, 0.28, "End")).toBe(1.6);
  expect(keyTarget(goals, undefined, "ArrowRight")).toBe(0); // the first key sets the lowest number
  expect(keyTarget(goals, undefined, "End")).toBe(1.6);
  expect(keyTarget(goals, 0.28, "Tab")).toBeNull();
  expect(keyTarget(options.previous_value_eur, 150e6, "ArrowRight")).toBe(151e6);
  expect(keyTarget(options.previous_value_eur, 500_000, "ArrowRight")).toBe(525_000);
  expect(keyTarget(options.previous_value_eur, 5e6, "ArrowRight")).toBe(5_100_000);
  expect(keyTarget(options.previous_value_eur, 25e6, "ArrowRight")).toBe(25_500_000);
});

test.each([
  ["goals_per_90", "0.31", 0.31], ["goals_per_90", " 0,31 ", 0.31], ["goals_per_90", "0,285", 0.285], ["goals_per_90", ".5", 0.5],
  ["goals_per_90", "-0.2", -0.2], ["goals_per_90", "−1", -1], ["goals_per_90", "", undefined], ["goals_per_90", "  ", undefined],
  ["goals_per_90", "abc", NaN], ["goals_per_90", "1.2.3", NaN], ["goals_per_90", "5k", NaN], ["goals_per_90", "1e3", NaN], ["goals_per_90", "-", NaN],
  ["minutes", "2,210", 2210], ["minutes", "2 210", 2210],
  ["previous_value_eur", "€134.3m", 134_300_000], ["previous_value_eur", "134.3", 134_300_000], ["previous_value_eur", "725k", 725_000],
  ["previous_value_eur", "€725K", 725_000], ["previous_value_eur", "1,250,000", 1_250_000], ["previous_value_eur", "2,5", 2_500_000],
  ["previous_value_eur", "725,000", 725_000], ["previous_value_eur", "€25,000", 25_000], ["mid_season_value_eur", "150,000", 150_000],
  ["previous_value_eur", "1,250", 1250], ["previous_value_eur", "1,234m", 1_234_000], ["previous_value_eur", "1,250k", 1_250_000], ["previous_value_eur", "0,725", 725_000],
  ["minutes", "2.210", 2210], ["previous_value_eur", "134.567", 134_567_000],
  ["previous_value_eur", "25000", 25_000], ["previous_value_eur", "3 million", 3_000_000], ["previous_value_eur", "lots", NaN], ["previous_value_eur", "€", NaN],
])("%s typed as '%s' is %s", (key, text, value) => {
  const read = readNumber(options[key], text);
  if (value === undefined || Number.isNaN(value)) expect(read).toBe(value);
  else expect(read).toBeCloseTo(value);
});
