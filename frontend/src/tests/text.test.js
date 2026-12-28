import { expect, test } from "vitest";
import { ALL_INPUTS, GROUPS, INPUT_NAMES, NOTICES, POSITIONS, SLIDES, STATS, wordsAboutBackend } from "../text.js";
import * as text from "../text.js";
import options from "./options.json";

test("the form shows each of the backend's inputs once", () => {
  expect([...ALL_INPUTS].sort()).toEqual(options.inputs.map((input) => input.key).sort());
  expect(Object.keys(INPUT_NAMES).sort()).toEqual([...ALL_INPUTS].sort());
  expect(GROUPS.flatMap((group) => group.inputs)).toEqual(ALL_INPUTS);
  expect(STATS).toHaveLength(8);
});

test("every position has a name for one player and for many", () => {
  const choices = options.inputs.find((input) => input.key === "position").choices;
  expect(Object.keys(POSITIONS).sort()).toEqual(choices.map((choice) => choice.value).sort());
});

test("four slides, and a message for every problem", () => {
  expect(SLIDES.map((slide) => slide.name)).toEqual(["Stats", "Value", "Similar", "Why"]);
  expect(Object.keys(NOTICES)).toEqual(["backend_off", "backend_stopped", "list_missing", "player_missing", "server_error"]);
});

// The examples are the ones in design/DESIGN.md.
test.each([
  [text.stillNeeded(["goals_per_90"]), "Still needed: goals."],
  [text.stillNeeded(["goals_per_90", "assists_per_90", "minutes", "age"]), "Still needed: goals, assists, minutes and age."],
  [text.stillNeeded(["goals_per_90", "assists_per_90", "minutes", "age", "league"]), "Still needed: goals, assists, minutes and 2 more."],
  [text.stillNeeded(text.ALL_INPUTS), "Set all 17 stats to get a prediction."],
  [text.changes([{ key: "goals_per_90", now: "1.09", real: "0.28" }]), "Goals: 1.09, really 0.28"],
  [text.changes(["goals_per_90", "assists_per_90", "minutes", "age"].map((key) => ({ key }))), "4 changes: goals, assists, minutes and age"],
  [text.changes(text.ALL_INPUTS.map((key) => ({ key }))), "17 changes: goals, assists, shots and 14 more"],
  [text.playerLine(["Arsenal"], "winger", 24), "Arsenal, winger, 24 years old. Stats from the year to June 2026."],
  [text.playersFound(1), "1 player found"],
  [text.playersFound(2), "2 players found"],
  [text.missingCount(1), "1 stat is still missing."],
  [text.missingCount(3), "3 stats are still missing."],
  [text.fixFirst("minutes"), "Fix the minutes first."],
  [text.LIMITS.goalsAboveOnTarget("1.09"), "Goals can't be higher than shots on target (1.09)."],
  [text.VERDICT.recorded("€110m", "3 June 2026", "€24.3m", -1), "Transfermarkt said €110m on 3 June 2026, €24.3m less than predicted."],
  [text.VERDICT.recorded("€110m", "3 June 2026", "€2m", 1), "Transfermarkt said €110m on 3 June 2026, €2m more than predicted."],
  [text.VERDICT.recorded("€110m", "3 June 2026", null, 1), "Transfermarkt said €110m on 3 June 2026, almost exactly as predicted."],
  [text.VERDICT.unknownName("Marco Bellini"), "Marco Bellini is not in our list. A shorter name or another spelling may help. The list has outfield players from the top five leagues with at least 900 minutes in the year to June 2026."],
  [text.WHY.title("earlier_values"), "Earlier market values move this prediction most"],
  [text.WHY.title("age"), "Age moves this prediction most"],
  [text.WHY.summary("Bukayo Saka", "earlier_values", 1, "€111.1m", "winger"), "For Bukayo Saka, they add €111.1m compared with a typical winger."],
  [text.WHY.summary(null, "league", -1, "€2m", "winger"), "For these stats, it takes off €2m compared with the middle of the five leagues."],
])("wording %#: %s", (written, approved) => expect(written).toBe(approved));

test("the start command is the one that works", () => {
  expect(text.COMMAND).toBe(".venv\\Scripts\\python.exe -m uvicorn backend.api.main:app");
});

test("headings have no full stop, sentences do", () => {
  expect([text.EMPTY.workingOut, text.EMPTY.noPrediction]).toEqual(["Working out the value", "No prediction yet"]);
  expect([text.FORM.workingOut, text.FORM.noPrediction]).toEqual(["Working out the value.", "No prediction yet."]);
});

test("the new prediction, for screen readers", () => {
  expect(text.spokenResult("134.3 million euros", "Undervalued")).toBe("Predicted value 134.3 million euros. Undervalued.");
  expect(text.YEAR_CHART.recordedOn("3 June 2026")).toBe("Transfermarkt, 3 June 2026");
});

test("online, no message asks a visitor to start the backend", () => {
  const online = wordsAboutBackend(true);
  expect(Object.keys(online)).toEqual(Object.keys(wordsAboutBackend(false)));
  expect(online.backend_off).toEqual({ title: "The website isn't answering.", text: "It may be waking up. Wait a minute, then try again." });
  expect(online.backend_stopped).toEqual({ title: "The website stopped answering.", text: "Your stats are safe. Wait a minute, then try again." });
  expect(JSON.stringify(Object.values(online))).not.toMatch(/backend|start it|project folder/i);
});
