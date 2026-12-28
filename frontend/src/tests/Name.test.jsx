// The player search on the Stats slide, with Reset and Clear
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { expect, test } from "vitest";
import App from "../App.jsx";
import { failure, json, noAnswer, refused, SAKA, useBackend } from "./backend.js";

const button = (name) => screen.getByRole("button", { name });
const noButton = (name) => expect(screen.queryByRole("button", { name })).toBeNull();
const name = () => screen.getByRole("combobox", { name: "Find a player, optional" });
const box = (label) => screen.getByRole("textbox", { name: label });
const line = () => document.getElementById("about-player").textContent;
const names = () => [...document.querySelectorAll(".names li b")].map((shown) => shown.textContent);
const count = (text) => waitFor(() => expect(screen.getAllByText(text).length).toBeGreaterThan(0));
const ABOUT_SAKA = "Arsenal, winger, 24 years old. Stats from the year to June 2026.";
const PALMER = { ...SAKA, id: 4, name: "Cole Palmer", clubs: ["Chelsea"], inputs: { ...SAKA.inputs, goals_per_90: 0.4 } };

const playerRequests = (backend) => backend.mock.calls.filter(([address]) => address.startsWith("/api/players/")).length;

async function openStats(answers) {
  const backend = useBackend({ "/api/players/4": json(PALMER), "/api/predict": noAnswer, ...answers });
  render(<StrictMode><App /></StrictMode>);
  await userEvent.click(button("Set the stats yourself"));
  await waitFor(() => expect(name().disabled).toBe(false));
  return backend;
}

async function pickSaka(answers) {
  const backend = await openStats(answers);
  await userEvent.type(name(), "saka{Enter}");
  await count("17 of 17");
  return backend;
}

async function write(label, text) {
  await userEvent.clear(box(label));
  await userEvent.type(box(label), `${text}{Enter}`);
}

test("the Stats slide starts with an optional search and nothing to reset or clear", async () => {
  await openStats();
  expect(name().placeholder).toBe("Find a player");
  expect(name().value).toBe("");
  expect(line()).toBe("Optional. A player fills in all the stats, or you can set them yourself.");
  expect(name().getAttribute("aria-describedby")).toBe("about-player");
  expect(screen.getByRole("heading", { level: 1, name: "Set the stats" })).toBeTruthy();
  noButton("Reset");
  noButton("Clear");
});

test("a player picked here fills in all the stats, and the typing position stays in the box", async () => {
  await pickSaka();
  expect(name().value).toBe("Bukayo Saka");
  expect(line()).toBe(ABOUT_SAKA);
  expect(box("Goals").value).toBe("0.28");
  expect(document.activeElement).toBe(name());
  expect([name().selectionStart, name().selectionEnd]).toEqual([0, "Bukayo Saka".length]); // typing starts a new search
  noButton("Reset");
  expect(button("Clear")).toBeTruthy();
});

test("a player picked on the opening page stands in the box", async () => {
  useBackend();
  render(<App />);
  const search = screen.getByRole("combobox", { name: "Find a player" });
  await waitFor(() => expect(search.disabled).toBe(false));
  await userEvent.type(search, "saka{Enter}");
  await userEvent.click(screen.getByRole("tab", { name: "Stats" }));
  await count("17 of 17");
  expect(name().value).toBe("Bukayo Saka");
});

test("another player replaces the stats, and the list says so first", async () => {
  await pickSaka();
  await userEvent.type(name(), "palmer", { initialSelectionStart: 0, initialSelectionEnd: 11 });
  expect(names()).toEqual(["Cole Palmer"]);
  expect(screen.getByText("Picking a player replaces the stats you have set.")).toBeTruthy();
  await userEvent.keyboard("{Enter}");
  await waitFor(() => expect(box("Goals").value).toBe("0.40"));
  expect(line()).toBe("Chelsea, winger, 24 years old. Stats from the year to June 2026.");
});

test("the name of a chosen player is selected when the box is reached by a click or by keyboard", async () => {
  await pickSaka();
  const isSelected = () => expect([name().selectionStart, name().selectionEnd]).toEqual([0, 11]);
  name().setSelectionRange(4, 4);
  await userEvent.click(name());
  await waitFor(isSelected); // the click itself puts the cursor into the name
  await userEvent.click(box("Goals"));
  name().setSelectionRange(4, 4);
  act(() => name().focus());
  isSelected();
});

test("the line is empty while the list is open, because the list has its own text", async () => {
  await openStats();
  await userEvent.type(name(), "silva");
  expect(line()).toBe("");
  expect(screen.getByText("3 players found")).toBeTruthy();
});

test("while another player loads, the line says so and Reset is away", async () => {
  await pickSaka({ "/api/players/4": () => new Promise(() => {}) });
  await write("Goals", "0.5");
  await userEvent.click(button("FootStatsEval"));
  await userEvent.type(screen.getByRole("combobox", { name: "Find a player" }), "palmer{Enter}");
  await userEvent.click(screen.getByRole("tab", { name: "Stats" }));
  expect(line()).toBe("Loading Cole Palmer's stats");
  expect(name().value).toBe("Cole Palmer");
  noButton("Reset");
  noButton("Clear");
});

test("Clear takes away the message about a player that didn't load", async () => {
  await openStats({ "/api/players/3": failure(500, "server_error", "Broken.") });
  await userEvent.type(name(), "saka{Enter}");
  await screen.findByRole("button", { name: "Try again" });
  await userEvent.click(button("Clear"));
  noButton("Try again");
});

test("the first letter of a new search already opens the list", async () => {
  await pickSaka();
  await userEvent.type(name(), "p", { initialSelectionStart: 0, initialSelectionEnd: 11 });
  expect(names()).toContain("Cole Palmer");
});

test("a chosen player isn't searched again, so no key brings back the real stats by accident", async () => {
  const backend = await pickSaka();
  await write("Goals", "0.5");
  const requests = playerRequests(backend);
  await userEvent.click(name());
  expect(names()).toEqual([]);
  await userEvent.keyboard("{ArrowDown}{Enter}{ArrowUp}{Enter}{Escape}{Escape}");
  await userEvent.tab();
  expect(name().value).toBe("Bukayo Saka");
  expect(names()).toEqual([]);
  expect(box("Goals").value).toBe("0.50");
  expect(line()).toBe("Goals: 0.50, really 0.28");
  expect(playerRequests(backend)).toBe(requests);
});

test("changing the name lets go of the player, but the numbers stay", async () => {
  await pickSaka();
  await write("Goals", "0.5");
  act(() => name().focus());
  await userEvent.keyboard("{End}x");
  expect(name().value).toBe("Bukayo Sakax");
  await userEvent.tab();
  expect(line()).toBe("Not in our list, but you can still predict.");
  expect(box("Goals").value).toBe("0.50");
  expect(document.querySelector(".changed")).toBeNull();
  noButton("Reset");
  await userEvent.type(name(), "{Backspace}", { initialSelectionStart: 12 });
  await userEvent.click(box("Age"));
  expect(line()).toBe("Pick a player from the list, or keep going without one.");
  expect(box("Goals").value).toBe("0.50");
});

test("a typed name stays when another slide opens", async () => {
  await openStats();
  await userEvent.type(name(), "Marco Bellini");
  await userEvent.click(screen.getByRole("tab", { name: "Why" }));
  await userEvent.click(screen.getByRole("tab", { name: "Stats" }));
  expect(name().value).toBe("Marco Bellini");
  expect(line()).toBe("Not in our list, but you can still predict.");
});

test("letters typed in the middle of a name stay in the middle", async () => {
  await openStats();
  await userEvent.type(name(), "sva");
  await userEvent.type(name(), "il", { initialSelectionStart: 1 });
  expect(name().value).toBe("silva");
  expect(name().selectionStart).toBe(3);
});

test("Reset brings back the real stats", async () => {
  const backend = await pickSaka();
  await write("Goals", "1.5");
  await write("Age", "30");
  const requests = playerRequests(backend);
  await userEvent.click(button("Reset"));
  expect(box("Goals").value).toBe("0.28");
  expect(box("Age").value).toBe("24");
  expect(line()).toBe(ABOUT_SAKA);
  expect(name().value).toBe("Bukayo Saka");
  expect(document.querySelector(".message").textContent).toBe("");
  noButton("Reset");
  expect(document.activeElement).toBe(screen.getByRole("tabpanel", { name: "Stats" })); // the button is gone
  expect(playerRequests(backend)).toBe(requests); // the page still knows them
});

test("Clear empties the whole form", async () => {
  await pickSaka();
  await write("Goals", "1.5");
  await userEvent.click(button("Clear"));
  expect(name().value).toBe("");
  for (const each of screen.getAllByRole("textbox")) expect(each.value).toBe("");
  expect(screen.getByRole("combobox", { name: "Position" }).value).toBe("");
  expect(screen.getAllByText("0 of 17").length).toBeGreaterThan(0);
  expect(line()).toBe("Optional. A player fills in all the stats, or you can set them yourself.");
  expect(document.querySelector(".message").textContent).toBe("");
  noButton("Clear");
  expect(document.activeElement).toBe(name()); // ready for the next search
});

test("Clear is there as soon as one stat or a name is set", async () => {
  await openStats();
  await write("Goals", "0");
  expect(button("Clear")).toBeTruthy();
  await write("Goals", " ");
  noButton("Clear");
  await userEvent.type(name(), "s");
  await userEvent.click(button("Clear"));
  expect(name().value).toBe("");
});

test("while a player loads, the name is there and a new name calls it off", async () => {
  let answer;
  await openStats({ "/api/players/3": () => new Promise((resolve) => { answer = resolve; }) });
  await write("Goals", "0.5");
  await userEvent.type(name(), "saka{Enter}");
  expect(name().value).toBe("Bukayo Saka");
  expect(line()).toBe("Loading Bukayo Saka's stats");
  expect(document.activeElement).toBe(name());
  noButton("Clear");
  await userEvent.type(name(), "palm", { initialSelectionStart: 0, initialSelectionEnd: 11 });
  expect(name().value).toBe("palm");
  expect(box("Goals").value).toBe("0.50");
  await act(async () => answer(new Response(JSON.stringify(SAKA))));
  expect(name().value).toBe("palm"); // the late answer changes nothing
  expect(box("Goals").value).toBe("0.50");
});

test("a player that doesn't load leaves the stats alone", async () => {
  const backend = await openStats({ "/api/players/3": failure(500, "server_error", "Broken.") });
  await write("Goals", "0.5");
  await userEvent.type(name(), "saka{Enter}");
  await screen.findByRole("button", { name: "Try again" });
  expect(box("Goals").value).toBe("0.50");
  expect(line()).toBe("Pick a player from the list, or keep going without one.");
  backend.change({ "/api/players/3": json(SAKA) });
  await userEvent.click(button("Try again"));
  await waitFor(() => expect(box("Goals").value).toBe("0.28"));
  expect(name().value).toBe("Bukayo Saka");
});

test("without the player list, the box is closed and the stats still work", async () => {
  const backend = useBackend({ "/api/players": refused });
  render(<App />);
  await userEvent.click(button("Set the stats yourself"));
  await count("0 of 17");
  expect(name().disabled).toBe(true);
  expect(line()).toBe("The player list is missing. Set the stats yourself.");
  backend.change({ "/api/players": () => new Promise(() => {}) });
  await userEvent.click(button("Try again"));
  expect(line()).toBe("Optional. A player fills in all the stats, or you can set them yourself."); // not missing yet
  await write("Goals", "0.5");
  expect(screen.getAllByText("1 of 17").length).toBeGreaterThan(0);
  await userEvent.click(button("Clear"));
  expect(document.activeElement).toBe(screen.getByRole("tabpanel", { name: "Stats" })); // the box is closed
});

test("while the page loads, the box says so", async () => {
  useBackend({ "/api/options": () => new Promise(() => {}), "/api/players": () => new Promise(() => {}) });
  window.history.replaceState(null, "", "/#stats");
  render(<App />);
  expect(name().placeholder).toBe("Loading players");
  expect(name().disabled).toBe(true);
});

test("a number typed right before Clear or a new player is replaced as well", async () => {
  await pickSaka();
  await userEvent.clear(box("Goals"));
  await userEvent.type(box("Goals"), "0.9");
  await userEvent.click(button("Clear"));
  expect(box("Goals").value).toBe("");
  await userEvent.type(box("Goals"), "0.9");
  await userEvent.type(name(), "saka");
  expect(box("Goals").value).toBe("0.90"); // leaving the box counts
  await userEvent.click(screen.getByRole("option", { name: /Bukayo Saka/ }));
  await waitFor(() => expect(box("Goals").value).toBe("0.28"));
});
