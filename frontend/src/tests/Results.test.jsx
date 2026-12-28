// The predicted value, its label and the similar players
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { expect, test } from "vitest";
import App from "../App.jsx";
import Spoken from "../components/Spoken.jsx";
import { failure, inForm, json, noAnswer, PREDICTION, questions, refused, SAKA, useBackend, withStatus } from "./backend.js";

const button = (name) => screen.getByRole("button", { name });
const tab = (name) => screen.getByRole("tab", { name });
const slide = (name) => screen.getByRole("tabpanel", { name });
const box = (label) => inForm("textbox", label);
const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const says = (text) => expect(slide("Value").textContent).toContain(text);
const settled = () => waitFor(() => expect(document.body.textContent).not.toMatch(/Updating|Working out/));
const warning = (code, message) => ({ code, fields: [], message });

/** Pick Saka on the opening page, which leads to his value. */
async function openSaka(answers) {
  const backend = useBackend(answers);
  render(<StrictMode><App /></StrictMode>);
  const search = screen.getByRole("combobox", { name: "Find a player" });
  await waitFor(() => expect(search.disabled).toBe(false));
  await userEvent.type(search, "saka{Enter}");
  await waitFor(() => expect(tab("Value").getAttribute("aria-selected")).toBe("true"));
  return backend;
}
async function openValue(answers) {
  const backend = await openSaka(answers);
  await screen.findByRole("heading", { level: 1, name: /predicted value/i });
  return backend;
}
async function write(label, text) {
  await userEvent.click(tab("Stats"));
  await userEvent.clear(box(label));
  await userEvent.type(box(label), `${text}{Enter}`);
}
/** The label, the recorded value, its date and the gap are nowhere, also not in hidden text or on another slide. */
async function expectNoTrace() {
  for (const name of ["Stats", "Value", "Similar", "Why"]) {
    await userEvent.click(tab(name));
    expect(document.body.innerHTML).not.toMatch(/Undervalued|€110m|110 million|3 June 2026|24\.3|Transfermarkt said/i);
  }
}

test("picking a player leads straight to the value and its label", async () => {
  const backend = await openValue();
  expect(title()).toBe("Bukayo Saka, predicted value €134.3m");
  says("Undervalued");
  says("Transfermarkt said €110m on 3 June 2026, €24.3m less than predicted.");
  says("Usual range, €113.4m to €153.6m. About two in three players fall inside.");
  expect(screen.getByText("Not a buying tip")).toBeTruthy();
  expect(questions(backend)).toEqual([{ player_id: 3, player_name: null, inputs: SAKA.inputs }]);
  expect(document.activeElement).toBe(slide("Value"));
});

test("a change takes the label and the real value away at once, before any answer", async () => {
  const backend = await openValue();
  backend.change({ "/api/predict": noAnswer });
  await write("Goals", "0.5");
  expect(within(slide("Stats")).getByText("Updating")).toBeTruthy();
  expect(within(slide("Stats")).getByText("€134.3m")).toBeTruthy(); // the old number stays, marked as old
  await expectNoTrace();
  await userEvent.click(tab("Value"));
  says("Updating");
});

test("changed stats get the hypothetical tag, and the backend still knows who was chosen", async () => {
  const backend = await openValue();
  await write("Goals", "0.5");
  await screen.findByText("Predicted, hypothetical stats");
  await expectNoTrace();
  await userEvent.click(tab("Value"));
  expect(title()).toBe("Bukayo Saka, predicted value €141.8m");
  says("Hypothetical stats");
  says("Made-up stats get no label.");
  expect(questions(backend).at(-1)).toMatchObject({ player_id: 3, inputs: { goals_per_90: 0.5 } });
});

test("Reset on the Value slide brings the label back", async () => {
  await openValue();
  await write("Goals", "0.5");
  await userEvent.click(tab("Value"));
  await userEvent.click(await screen.findByRole("button", { name: "Reset to real stats" }));
  await screen.findByText("Undervalued");
  expect(title()).toBe("Bukayo Saka, predicted value €134.3m");
  expect(document.activeElement).toBe(slide("Value"));
});

test("typing the real number back works like Reset", async () => {
  await openValue();
  await write("Goals", "0.5");
  await settled();
  await write("Goals", "0.28");
  await settled();
  await userEvent.click(tab("Value"));
  says("Undervalued");
});

test("an answer to older stats is ignored", async () => {
  const backend = await openValue();
  const late = [];
  backend.change({ "/api/predict": () => new Promise((resolve) => { late.push(resolve); }) });
  await write("Goals", "0.5");
  await waitFor(() => expect(late).toHaveLength(1));
  await write("Goals", "0.6");
  await waitFor(() => expect(late).toHaveLength(2));
  const answer = (value) => new Response(JSON.stringify(withStatus("hypothetical", { predicted_value_eur: value })));
  await act(async () => late[1](answer(60e6)));
  await act(async () => late[0](answer(50e6)));
  expect(within(slide("Stats")).getByText("€60m")).toBeTruthy();
});

test("many quick changes are one question", async () => {
  const backend = await openValue();
  await userEvent.click(tab("Stats"));
  screen.getByRole("slider", { name: "Goals" }).focus();
  await userEvent.keyboard("{ArrowRight>8/}");
  await screen.findByText("Predicted, hypothetical stats");
  expect(questions(backend)).toHaveLength(2);
});

test.each([
  ["fairly_valued", 128000000, "Fairly valued", "€6.3m less than predicted."],
  ["overvalued", 160000000, "Overvalued", "€25.7m more than predicted."],
  ["fairly_valued", 134303000, "Fairly valued", "almost exactly as predicted."],
])("the label %s for %i", async (label, value, word, gap) => {
  const comparison = { ...PREDICTION.comparison, label, recorded_value_eur: value, gap_eur: value - PREDICTION.predicted_value_eur };
  await openValue({ "/api/predict": json({ ...PREDICTION, comparison }) });
  says(word);
  says(gap);
});

test("amounts that would look the same get more decimals", async () => {
  const comparison = { ...PREDICTION.comparison, label: "overvalued", recorded_value_eur: 2000000, gap_eur: 500000 };
  await openValue({
    "/api/predict": json({ ...PREDICTION, predicted_value_eur: 1500000, fair_range_eur: { low: 1100000, high: 1988082 }, comparison }),
  });
  says("Transfermarkt said €2m");
  says("Usual range, €1.1m to €1.99m.");
});

test("a player without a market value gets no label", async () => {
  await openValue({ "/api/predict": json(withStatus("no_recorded_value")) });
  says("No label");
  says("We have no market value for Bukayo Saka from summer 2026.");
});

test("without the player, there is no label, and the reason depends on the name", async () => {
  const backend = await openValue();
  await userEvent.click(tab("Stats"));
  const name = screen.getByRole("combobox", { name: "Find a player, optional" });
  await userEvent.clear(name);
  await settled();
  await expectNoTrace();
  await userEvent.click(tab("Value"));
  expect(title()).toBe("Predicted value €134.3m");
  says("Pick a player to compare with a real market value.");

  await userEvent.click(tab("Stats"));
  await userEvent.type(screen.getByRole("combobox", { name: "Find a player, optional" }), "Marco Bellini");
  await settled();
  await userEvent.click(tab("Value"));
  expect(title()).toBe("Marco Bellini, predicted value €134.3m");
  says("Marco Bellini is not in our list. A shorter name or another spelling may help. The list has outfield players from the top five leagues with at least 900 minutes in the year to June 2026.");
  expect(questions(backend)).toHaveLength(3); // the letters after the first one change nothing

  await userEvent.click(tab("Stats"));
  await userEvent.clear(screen.getByRole("combobox", { name: "Find a player, optional" }));
  await userEvent.type(screen.getByRole("combobox", { name: "Find a player, optional" }), "saka");
  await settled();
  await userEvent.click(tab("Value"));
  expect(title()).toBe("Predicted value €134.3m");
  says("Pick a player from the list to get a label.");
});

test("a less certain prediction says so and why", async () => {
  await openValue({ "/api/predict": json({ ...PREDICTION, warnings: [warning("few_examples", "Few players this young.")] }) });
  says("This prediction is less certain");
  says("Few players this young.");
});

test("when the backend stops, the old number is marked and the stats are safe", async () => {
  const backend = await openValue();
  backend.change({ "/api/predict": refused });
  await write("Goals", "0.5");
  await screen.findByText("The backend stopped answering.");
  expect(within(slide("Stats")).getByText("Not updated")).toBeTruthy();
  expect(box("Goals").value).toBe("0.50");
  await expectNoTrace();
  await userEvent.click(tab("Value"));
  says("Not updated");
  says("The backend has to run first.");

  backend.change({ "/api/predict": json(withStatus("hypothetical", { predicted_value_eur: 141800000 })) });
  await userEvent.click(button("Try again"));
  await screen.findByText("Hypothetical stats");
  expect(screen.queryByText("The backend stopped answering.")).toBeNull();
  expect(document.activeElement).toBe(slide("Value"));
});

test("a question that failed before is asked again", async () => {
  const backend = await openSaka({ "/api/predict": refused });
  await screen.findByText("The backend stopped answering.");
  backend.change({ "/api/predict": json(PREDICTION) });
  await write("Goals", "0.5");
  await settled();
  expect(screen.queryByText("The backend stopped answering.")).toBeNull();
  await userEvent.click(button("Reset"));
  await settled();
  expect(screen.queryByText("The backend stopped answering.")).toBeNull();
  await userEvent.click(tab("Value"));
  says("Undervalued");
});

test("picking the same player again after a failure asks again", async () => {
  const backend = await openSaka({ "/api/predict": refused });
  await screen.findByText("The backend stopped answering.");
  backend.change({ "/api/predict": json(PREDICTION) });
  await userEvent.click(button("FootStatsEval"));
  await userEvent.type(screen.getByRole("combobox", { name: "Find a player" }), "saka{Enter}");
  await screen.findByText("Undervalued");
});

test("after a change, Try again no longer brings the player that didn't load", async () => {
  const backend = await openValue({ "/api/players/4": refused });
  await userEvent.click(tab("Similar"));
  await userEvent.click(button("Use Cole Palmer's stats"));
  await screen.findByText("The backend stopped answering.");
  backend.change({ "/api/predict": refused, "/api/players/4": json({ ...SAKA, id: 4, name: "Cole Palmer" }) });
  await write("Goals", "0.5");
  await within(slide("Stats")).findByText("Not updated");
  backend.change({ "/api/predict": json(withStatus("hypothetical")) });
  await userEvent.click(button("Try again"));
  await settled();
  expect(screen.getByDisplayValue("Bukayo Saka")).toBeTruthy();
  expect(box("Goals").value).toBe("0.50");
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
});

const stopped = () => screen.queryByText("The backend stopped answering.");

test("while the backend is off, the notice stays through every change until an answer arrives", async () => {
  const backend = await openValue();
  backend.change({ "/api/predict": refused });
  await write("Goals", "0.5");
  await waitFor(() => expect(stopped()).toBeTruthy());
  let gone = false;
  const watcher = new MutationObserver(() => { gone ||= !stopped(); });
  watcher.observe(document.body, { childList: true, subtree: true });
  await write("Goals", "0.6");
  expect(within(slide("Stats")).getByText("Updating")).toBeTruthy();
  await within(slide("Stats")).findByText("Not updated");
  watcher.disconnect();
  expect(gone).toBe(false);
  backend.change({ "/api/predict": json(withStatus("hypothetical")) });
  await write("Goals", "0.7");
  await settled();
  expect(stopped()).toBeNull();
});

test("a finger that only scrolls doesn't end the notice, a new name does", async () => {
  await openValue({ "/api/players/4": failure(500, "server_error", "Broken.") });
  await userEvent.click(tab("Similar"));
  await userEvent.click(button("Use Cole Palmer's stats"));
  await screen.findByText("Cole Palmer's stats didn't load.");
  const assists = screen.getByRole("slider", { name: "Assists" });
  fireEvent.pointerDown(assists);
  fireEvent.change(assists, { target: { value: "0.9" } }); // the browser moves the slider first
  fireEvent.pointerCancel(assists); // and then notices that the finger scrolls
  expect(box("Assists").value).toBe("0.20");
  expect(screen.getByText("Cole Palmer's stats didn't load.")).toBeTruthy();
  await userEvent.type(screen.getByRole("combobox", { name: "Find a player, optional" }), "x");
  expect(screen.queryByText("Cole Palmer's stats didn't load.")).toBeNull();
});

test("a first prediction that fails gives the reason", async () => {
  await openSaka({ "/api/predict": failure(500, "server_error", "Broken.") });
  await screen.findByRole("heading", { name: "No prediction yet" });
  says("The server had a problem.");
  expect(screen.getByText("Something went wrong on the server.")).toBeTruthy();
  await userEvent.click(button("Go to stats"));
  expect(screen.getByText("No prediction yet.")).toBeTruthy();
});

test("while the first prediction is on its way, the page says so", async () => {
  await openSaka({ "/api/predict": noAnswer });
  await screen.findByRole("heading", { name: "Working out the value" });
  await userEvent.click(tab("Stats"));
  expect(screen.getByText("Working out the value.")).toBeTruthy();
  expect(screen.getAllByText("17 of 17").length).toBeGreaterThan(0);
});

test("a number that the backend refuses is explained at its input", async () => {
  const message = "Goals per 90 must be between 0 and 0.4.";
  const backend = await openValue();
  backend.change({ "/api/predict": failure(422, "validation_error", "Please fix 1 input.", { goals_per_90: message }) });
  await write("Goals", "0.5");
  await waitFor(() => expect(document.getElementById("clash").textContent).toBe(message));
  expect(box("Goals").getAttribute("aria-invalid")).toBe("true");
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  await userEvent.click(tab("Value"));
  says("Fix the goals first.");
  backend.change({ "/api/predict": json(withStatus("hypothetical")) });
  await write("Goals", "0.3");
  await settled();
  expect(document.getElementById("clash").textContent).toBe("");
});

test("a refusal that names no input is a server problem", async () => {
  await openSaka({ "/api/predict": failure(422, "validation_error", "Cannot be read.") });
  await screen.findByText("Something went wrong on the server.");
});

test("numbers that don't fit together get no prediction until they are fixed", async () => {
  const backend = await openValue({
    "/api/players/3": json({ ...SAKA, inputs: { ...SAKA.inputs, matches: 38, minutes: 3300 } }),
    "/api/predict": json(PREDICTION),
  });
  await userEvent.click(tab("Stats"));
  await userEvent.selectOptions(inForm("combobox", "League"), "bundesliga");
  expect(within(slide("Stats")).getByText("Not updated")).toBeTruthy();
  await expectNoTrace();
  await userEvent.click(tab("Value"));
  says("Fix the minutes first.");
  expect(questions(backend)).toHaveLength(1);
});

test("without all stats there is no result", async () => {
  await openValue();
  await userEvent.click(tab("Stats"));
  await userEvent.clear(box("Goals"));
  await userEvent.tab();
  expect(screen.getAllByText("16 of 17").length).toBeGreaterThan(0);
  await userEvent.click(tab("Value"));
  expect(title()).toBe("The predicted value goes here");
  says("1 stat is still missing.");
  await expectNoTrace();
});

test("while another player loads the label is away, and it returns when that fails", async () => {
  let fail;
  await openValue({ "/api/players/4": () => new Promise((_, reject) => { fail = reject; }) });
  await userEvent.click(button("FootStatsEval"));
  await userEvent.type(screen.getByRole("combobox", { name: "Find a player" }), "palmer{Enter}");
  says("Loading");
  await expectNoTrace();
  await userEvent.click(tab("Value"));
  await act(async () => fail(new TypeError("Failed to fetch")));
  says("Undervalued");
});

test("a chosen similar player never stands in the old list with their real market value", async () => {
  const palmer = { ...SAKA, id: 4, name: "Cole Palmer" }; // first in Saka's list, with €90m
  const backend = await openValue({ "/api/players/4": json(palmer) });
  await userEvent.click(tab("Similar"));
  expect(slide("Similar").textContent).toContain("€90m");
  backend.change({ "/api/predict": noAnswer });
  await userEvent.click(button("Use Cole Palmer's stats"));
  await waitFor(() => expect(screen.getByRole("combobox", { name: "Find a player, optional" }).value).toBe("Cole Palmer"));
  const editName = () => userEvent.type(screen.getByRole("combobox", { name: "Find a player, optional" }), "{End}{Backspace}{Tab}");
  for (const step of [null, () => write("Goals", "0.1"), editName]) {
    await userEvent.click(tab("Stats"));
    await step?.();
    for (const name of ["Similar", "Value", "Why", "Stats"]) {
      await userEvent.click(tab(name));
      expect(document.body.innerHTML).not.toMatch(/€90m|€134\.3m|Bukayo Saka/); // also nothing of the player before
    }
  }
});

test("a sign without a letter is not a name", async () => {
  const backend = await openValue();
  await userEvent.click(tab("Stats"));
  const name = screen.getByRole("combobox", { name: "Find a player, optional" });
  await userEvent.clear(name);
  await userEvent.type(name, "'");
  await userEvent.click(tab("Value"));
  await settled();
  expect(title()).toBe("Predicted value €134.3m");
  says("Pick a player to compare with a real market value.");
  expect(questions(backend).at(-1).player_name).toBeNull();
});

test("a screen reader hears the new prediction after a pause", async () => {
  await openValue();
  const spoken = document.getElementById("spoken");
  expect(spoken.getAttribute("role")).toBe("status");
  expect(spoken.textContent).toBe("");
  await waitFor(() => expect(spoken.textContent).toBe("Predicted value 134.3 million euros. Undervalued."), { timeout: 1500 });
  await write("Goals", "0.5");
  expect(spoken.textContent).toBe("");
  await waitFor(() => expect(spoken.textContent).toBe("Predicted value 141.8 million euros. Hypothetical stats."), { timeout: 2500 });
});

test("a quick new prediction never brings back the old words for a screen reader", async () => {
  const { rerender } = render(<Spoken text="Undervalued." />);
  await screen.findByText("Undervalued.");
  rerender(<Spoken text="" />);
  rerender(<Spoken text="Hypothetical stats." />);
  expect(screen.getByRole("status").textContent).toBe("");
  await screen.findByText("Hypothetical stats.");
});

test("the buttons at the bottom lead through the slides", async () => {
  await openValue();
  await userEvent.click(button("See similar players"));
  expect(document.activeElement).toBe(slide("Similar"));
  await userEvent.click(button("See why"));
  expect(screen.queryByText("No prediction yet")).toBeNull();
  expect(screen.queryByRole("button", { name: /^See/ })).toBeNull();
  await userEvent.click(tab("Stats"));
  await userEvent.click(button("See the value"));
  expect(document.activeElement).toBe(slide("Value"));
});

test("See the value leads to the first stat that is missing", async () => {
  useBackend();
  render(<App />);
  await userEvent.click(button("Set the stats yourself"));
  await screen.findAllByText("0 of 17");
  await write("Goals", "0.5");
  await userEvent.click(button("See the value"));
  expect(document.activeElement).toBe(box("Assists"));
  for (const name of ["Shots", "Shots on target", "Crosses", "Fouls won"]) await write(name, "2");
  await write("Assists", "0.1");
  await userEvent.click(button("See the value")); // the next one is in another group
  expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Interceptions" }));
});

async function openSimilar(answers) {
  const backend = await openValue(answers);
  await userEvent.click(tab("Similar"));
  return backend;
}

test("five similar players with their own details and values", async () => {
  await openSimilar();
  expect(title()).toBe("Bukayo Saka plays like Cole Palmer");
  const similar = slide("Similar").textContent;
  expect(similar).toContain("Similar style, not similar quality");
  expect(similar).toContain("Style group: players with more shots on target and shots than the average winger.");
  const players = screen.getAllByRole("button", { pressed: false }).concat(screen.getAllByRole("button", { pressed: true }));
  expect(players).toHaveLength(5);
  expect(button(/Cole Palmer.*€90m/).getAttribute("aria-pressed")).toBe("true");
  expect(similar).toContain("Arsenal, Premier League, age 24");
  expect(similar).toContain("Chelsea, Premier League, age 24");
  await userEvent.click(button(/Silvan Widmer.*€900k/));
  expect(slide("Similar").textContent).toContain("Mainz 05, Bundesliga, age 33");
});

test("another similar player can be picked and used", async () => {
  const backend = await openSimilar({ "/api/players/2": json({ ...SAKA, id: 2, name: "Bernardo Silva" }) });
  await userEvent.click(button(/Bernardo Silva/));
  expect(title()).toBe("Bukayo Saka plays like Bernardo Silva");
  await userEvent.click(tab("Value"));
  await userEvent.click(tab("Similar"));
  expect(title()).toBe("Bukayo Saka plays like Bernardo Silva"); // the choice stays
  await userEvent.click(button("Use Bernardo Silva's stats"));
  await screen.findByDisplayValue("Bernardo Silva");
  expect(document.activeElement).toBe(slide("Stats"));
  await settled();
  expect(questions(backend).at(-1).player_id).toBe(2);
  await userEvent.click(tab("Similar"));
  expect(title()).toBe("Bernardo Silva plays like Cole Palmer"); // a new result starts with its closest match
});

test("when nobody is really similar, the page says so", async () => {
  await openSimilar({ "/api/predict": json({ ...PREDICTION, warnings: [warning("nobody_similar", "Far away.")] }) });
  expect(title()).toBe("Bukayo Saka is closest to Cole Palmer");
  expect(slide("Similar").textContent).toContain("No real player is really like this");
  await userEvent.click(button(/Bernardo Silva/));
  expect(title()).toBe("Bukayo Saka compared with Bernardo Silva");
  await userEvent.click(tab("Value"));
  expect(slide("Value").textContent).not.toContain("less certain"); // that is another warning
});

test("stats that are exactly a real player's say so", async () => {
  const [first, ...others] = PREDICTION.similar_players;
  await openSimilar({ "/api/predict": json({ ...PREDICTION, similar_players: [{ ...first, distance: 0 }, ...others] }) });
  expect(title()).toBe("Bukayo Saka has the same style stats as Cole Palmer");
});

test("old similar players are marked as old", async () => {
  const backend = await openSimilar();
  backend.change({ "/api/predict": noAnswer });
  await write("Goals", "0.5");
  await userEvent.click(tab("Similar"));
  expect(screen.getAllByText("Updating").length).toBeGreaterThan(0);
  expect(slide("Similar").querySelector(".old")).toBeTruthy();
});
