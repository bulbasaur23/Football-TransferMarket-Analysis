import { expect, test } from "vitest";
import { date, enoughDecimals, euros, joinWords, lowerFirst, spokenEuros, writeEffect, writeValue } from "../format.js";
import options from "./options.json";

test.each([
  [134_312_345, 1, "€134.3m"], [110_000_000, 1, "€110m"], [933_400, 1, "€933k"], [1_000_000, 1, "€1m"],
  [1_988_082, 2, "€1.99m"], [446_000, 1, "€446k"], [25_000, 1, "€25k"], [0, 1, "€0"],
  [999_999, 1, "€1m"], [999_400, 1, "€999k"],
])("%i with %i decimal is %s", (amount, decimals, text) => expect(euros(amount, decimals)).toBe(text));

test("different amounts never look the same", () => {
  expect(enoughDecimals([134_300_000, 110_000_000])).toBe(1);
  expect(enoughDecimals([2_000_000, 1_988_082])).toBe(2);
  expect(enoughDecimals([2_000_000, 2_000_000])).toBe(1); // equal amounts may look equal
  expect(enoughDecimals([2_000_000, 2_000_001])).toBe(3); // more would not help a reader
});

test("amounts for screen readers", () => {
  expect(spokenEuros(134_312_345)).toBe("134.3 million euros");
  expect(spokenEuros(134_567_000, 3)).toBe("134.567 million euros");
  expect(spokenEuros(446_000)).toBe("446 thousand euros");
  expect(spokenEuros(999_999)).toBe("1 million euros");
});

test("dates, lists and small letters", () => {
  expect(date("2026-06-03")).toBe("3 June 2026");
  expect(joinWords([])).toBe("");
  expect(joinWords(["goals"])).toBe("goals");
  expect(joinWords(["goals", "assists", "age"])).toBe("goals, assists and age");
  expect(lowerFirst("Shots on target")).toBe("shots on target");
});

test("inputs are written in their own way", () => {
  const input = (key) => options.inputs.find((entry) => entry.key === key);
  expect(writeValue(input("previous_value_eur"), 1_250_000)).toBe("€1.25m");
  expect(writeValue(input("mid_season_value_eur"), 725_000)).toBe("€725k");
  expect(writeValue(input("minutes"), 2210)).toBe("2,210");
  expect(writeValue(input("goals_per_90"), 0.2)).toBe("0.20");
  expect(writeValue(input("league"), "premier_league")).toBe("Premier League");
});

test.each([
  [111107794, true, "+€111.1m"], [-705334, true, "−€0.7m"], [0, true, "€0"], [40000, true, "under €0.1m"], [-49999, true, "under €0.1m"],
  [2e6, true, "+€2m"], [54321, false, "+€54k"], [-1200, false, "−€1k"], [300, false, "under €1k"],
])("an effect of %i is written as %s, %s", (effect, inMillions, text) => {
  expect(writeEffect(effect, inMillions)).toBe(text);
});
