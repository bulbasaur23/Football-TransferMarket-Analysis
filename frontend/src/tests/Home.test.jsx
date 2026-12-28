import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { expect, test } from "vitest";
import App from "../App.jsx";
import { placeOnPitch } from "../players.js";
import { failure, inForm, json, noAnswer, PLAYERS, refused, SAKA, useBackend } from "./backend.js";

const notice = () => document.querySelector(".wrap[role=alert]");
const button = (name) => screen.getByRole("button", { name });
const search = () => screen.getByRole("combobox", { name: "Find a player" });
const chosenName = () => screen.getByRole("combobox", { name: "Find a player, optional" });
const found = () => screen.queryAllByRole("option").map((option) => option.textContent);
const openStats = () => userEvent.click(screen.getByRole("tab", { name: "Stats" }));
const lit = () => document.querySelectorAll(".pitch-found circle").length;

/** Predictions have their own tests, so here the backend never answers them. */
async function openHome(answers) {
  const backend = useBackend({ "/api/predict": noAnswer, ...answers });
  render(<StrictMode><App /></StrictMode>);
  await waitFor(() => expect(search().disabled).toBe(false));
  return backend;
}

test("the site opens on one question and a search", async () => {
  await openHome();
  expect(screen.getByRole("heading", { level: 1, name: "What is a player worth?" })).toBeTruthy();
  expect(search().placeholder).toBe("Find a player");
  expect(screen.queryByRole("tab")).toBeNull();
  expect(screen.queryByRole("option")).toBeNull();
  expect(document.querySelectorAll(".pitch-everyone circle")).toHaveLength(PLAYERS.length);
  expect(screen.getByText("Each dot is one of our 5 players, placed by position. The exact spot is random.")).toBeTruthy();
});

test("typing lists the matching players and lights them up on the pitch", async () => {
  await openHome();
  await userEvent.type(search(), "silva");
  expect(screen.getByText("3 players found")).toBeTruthy();
  expect(found()).toEqual([
    "André SilvaElche, striker, born 1995",
    "Bernardo SilvaManchester City, winger, born 1994",
    "Silvan WidmerMainz 05, winger, born 1993",
  ]);
  expect(lit()).toBe(3);
  expect(document.querySelector(".pitch").className).toBe("pitch searching"); // the other dots fade
  expect(document.querySelector(".pitch-name")).toBeNull();
  await userEvent.keyboard("{ArrowDown}{ArrowDown}");
  expect(document.querySelector(".pitch-name").textContent).toBe("Bernardo Silva");
  await userEvent.clear(search());
  expect(found()).toEqual([]);
  expect(lit()).toBe(0);
  expect(search().getAttribute("aria-expanded")).toBe("false");
});

test("Enter picks the only match, and the value opens with all stats set", async () => {
  await openHome();
  await userEvent.type(search(), "saka{Enter}");
  expect(document.activeElement).toBe(screen.getByRole("tabpanel", { name: "Value" }));
  await openStats();
  expect(await screen.findByDisplayValue("Bukayo Saka")).toBeTruthy();
  expect(screen.getByText("Arsenal, winger, 24 years old. Stats from the year to June 2026.")).toBeTruthy();
  expect(screen.getAllByText("17 of 17").length).toBeGreaterThan(0);
  const filled = {
    Goals: "0.28", Assists: "0.20", Crosses: "4.94", Minutes: "2,210", Starts: "26", "Team points": "2.26", Age: "24",
    "Value last year": "€150m", "Value mid-season": "€130m",
  };
  for (const [name, value] of Object.entries(filled)) expect(inForm("textbox", name).value).toBe(value);
  expect(screen.getByDisplayValue("Premier League")).toBeTruthy();
  expect(screen.getByDisplayValue("Winger or attacking midfielder")).toBeTruthy();
  expect(screen.getByText("Working out the value.")).toBeTruthy();
});

test("a click picks a player", async () => {
  await openHome();
  await userEvent.type(search(), "a");
  await userEvent.click(screen.getByRole("option", { name: /Bukayo Saka/ }));
  await openStats();
  expect(await screen.findByDisplayValue("Bukayo Saka")).toBeTruthy();
  await screen.findAllByText("17 of 17");
});

test("Enter picks nobody while several players match", async () => {
  await openHome();
  await userEvent.type(search(), "silva{Enter}");
  expect(search().value).toBe("silva");
});

test("leaving the box never picks a player", async () => {
  const backend = await openHome();
  await userEvent.type(search(), "silva{ArrowDown}");
  await userEvent.tab();
  expect(document.activeElement).toBe(button("Set the stats yourself"));
  expect(search().value).toBe("silva");
  expect(found()).toEqual([]);
  expect(backend.mock.calls.some(([address]) => /players\/\d/.test(address))).toBe(false);
});

test("a name that isn't in the list is explained", async () => {
  await openHome();
  await userEvent.type(search(), "Marco Bellini");
  expect(screen.getByText("Marco Bellini is not in our list.")).toBeTruthy();
  expect(screen.getByText(/A shorter name or another spelling may help\. The list has outfield players from the top five leagues with at least 900 minutes in the year to June 2026\. You can still predict without a player\./)).toBeTruthy();
});

test("a long list shows the first fifty and says so", async () => {
  const many = Array.from({ length: 80 }, (_, id) => ({ ...PLAYERS[0], id, name: `Player ${id}`, search_name: `player ${id}` }));
  await openHome({ "/api/players": json(many) });
  await userEvent.type(search(), "player");
  expect(found()).toHaveLength(50);
  expect(screen.getByText("80 players found. These are the first 50.")).toBeTruthy();
  expect(lit()).toBe(80);
});

test("while the players load, the search waits", () => {
  useBackend({ "/api/players": () => new Promise(() => {}) });
  render(<App />);
  expect(search().disabled).toBe(true);
  expect(search().placeholder).toBe("Loading players");
});

test.each([
  ["The backend has to run first.", refused], ["The server had a problem.", failure(500, "server_error")],
])("without the form, the page doesn't ask anyone to set stats: %s", async (reason, answer) => {
  useBackend({ "/api/options": answer, "/api/players": answer });
  render(<StrictMode><App /></StrictMode>);
  expect(await screen.findByText(reason)).toBeTruthy();
  expect(screen.queryByText("The player list is missing. Set the stats yourself.")).toBeNull();
});

test("without the player list, the opening page points to the stats", async () => {
  useBackend({ "/api/players": refused });
  render(<App />);
  expect(await screen.findByText("The player list is missing. Set the stats yourself.")).toBeTruthy();
  expect(search().disabled).toBe(true);
  expect(screen.queryByText(/Each dot/)).toBeNull();
});

test("the site name leads back to the opening page, and the stats stay", async () => {
  await openHome();
  await userEvent.type(search(), "saka{Enter}");
  await screen.findAllByText("17 of 17");
  await userEvent.click(button("FootStatsEval"));
  expect(screen.getByRole("heading", { name: "What is a player worth?" })).toBeTruthy();
  await userEvent.type(search(), "silva");
  expect(screen.getByText("Picking a player replaces the stats you have set.")).toBeTruthy();
  await userEvent.click(button("Set the stats yourself"));
  expect(screen.getAllByText("17 of 17").length).toBeGreaterThan(0);
});

test("the browser's Back button returns to the opening page", async () => {
  await openHome();
  await userEvent.click(button("Set the stats yourself"));
  expect(window.location.hash).toBe("#stats");
  await userEvent.click(screen.getByRole("tab", { name: "Why" }));
  expect(window.location.hash).toBe("#why");
  act(() => {
    window.history.replaceState(null, "", "/"); // what the browser does before it tells the page
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  expect(screen.getByRole("heading", { name: "What is a player worth?" })).toBeTruthy();
});

test("an address with a slide opens that slide", async () => {
  window.history.replaceState(null, "", "/#similar");
  useBackend();
  render(<App />);
  expect(await screen.findByRole("heading", { name: "Five similar players go here" })).toBeTruthy();
});

test("while a player loads, the page says so and shows no numbers", async () => {
  let answer;
  await openHome({ "/api/players/3": () => new Promise((resolve) => { answer = resolve; }) });
  await userEvent.type(search(), "saka{Enter}");
  await openStats();
  expect(screen.getByText("Loading Bukayo Saka's stats")).toBeTruthy();
  expect(screen.queryByPlaceholderText("Not set")).toBeNull();
  await act(async () => answer(new Response(JSON.stringify(SAKA))));
  expect(screen.getAllByText("17 of 17").length).toBeGreaterThan(0);
});

test("only the newest choice counts", async () => {
  let answerPalmer;
  await openHome({ "/api/players/4": () => new Promise((resolve) => { answerPalmer = resolve; }) });
  await userEvent.type(search(), "palmer{Enter}");
  await userEvent.click(button("FootStatsEval"));
  await userEvent.type(search(), "saka{Enter}");
  await screen.findAllByText("17 of 17");
  await act(async () => answerPalmer(new Response(JSON.stringify({ ...SAKA, id: 4, name: "Cole Palmer" }))));
  await openStats();
  expect(chosenName().value).toBe("Bukayo Saka");
});

test.each([
  ["the server fails", failure(500, "server_error", "Broken."), "Bukayo Saka's stats didn't load. Your own stats haven't changed."],
  ["the backend stops", refused, "The backend stopped answering. Your stats are safe. Start it again, then try again."],
])("a player that doesn't load can be tried again when %s", async (_, answer, message) => {
  const backend = await openHome({ "/api/players/3": answer });
  await userEvent.type(search(), "saka{Enter}");
  await screen.findByRole("button", { name: "Try again" });
  expect(notice().textContent).toContain(message);
  expect(screen.getAllByText("0 of 17").length).toBeGreaterThan(0);
  backend.change({ "/api/players/3": json(SAKA) });
  await userEvent.click(button("Try again"));
  await screen.findAllByText("17 of 17");
  expect(notice().textContent).toBe("");
});

test("with all stats set, a result slide no longer asks for stats", async () => {
  await openHome();
  await userEvent.type(search(), "saka{Enter}");
  await screen.findAllByText("17 of 17");
  const slide = screen.getByRole("tabpanel", { name: "Value" });
  expect(within(slide).getByRole("heading", { name: "Working out the value" })).toBeTruthy();
  expect(within(slide).queryByText("Pick a player, or set all 17 stats.")).toBeNull();
});

test("letters typed in the middle of a name stay in the middle", async () => {
  // The search library loses the typing position when its text is updated too late, and fast typing then loses letters.
  await openHome();
  await userEvent.type(search(), "sva");
  await userEvent.type(search(), "il", { initialSelectionStart: 1, initialSelectionEnd: 1 });
  expect(search().value).toBe("silva");
});

test("Escape closes the list, and once more empties the box", async () => {
  await openHome();
  await userEvent.type(search(), "silva{Escape}");
  expect(found()).toEqual([]);
  expect(search().value).toBe("silva");
  await userEvent.keyboard("{Escape}");
  expect(search().value).toBe("");
});

test("the lit dots and the name belong to the players that were found", async () => {
  await openHome();
  const spots = placeOnPitch(PLAYERS);
  await userEvent.type(search(), "palmer");
  const { x, y } = spots[3]; // Cole Palmer is fourth in the list
  for (const dot of document.querySelectorAll(".pitch-found circle")) {
    expect([dot.getAttribute("cx"), dot.getAttribute("cy")]).toEqual([String(x), String(y)]);
  }
  expect(document.querySelector(".pitch-name").style.getPropertyValue("--wide-x")).toBe(`${((x + 1) / 107) * 100}%`);
  // On a phone the attack goes up, so a player near the goal stands near the top.
  expect(document.querySelector(".pitch-name").style.getPropertyValue("--tall-y")).toBe(`${((106 - x) / 107) * 100}%`);
});

test("a single match stays ready for Enter after clicks and mouse moves", async () => {
  await openHome();
  await userEvent.type(search(), "saka");
  await userEvent.click(search());
  expect(found()).toHaveLength(1);
  expect(screen.getByRole("option").getAttribute("aria-selected")).toBe("true");
  await userEvent.hover(screen.getByRole("option"));
  await userEvent.unhover(screen.getByRole("option"));
  await userEvent.click(document.body);
  await userEvent.click(search());
  await userEvent.keyboard("{Enter}");
  await screen.findAllByText("17 of 17");
});

test("Enter without a highlighted name keeps the list open", async () => {
  await openHome();
  await userEvent.type(search(), "silva{Enter}");
  expect(found()).toHaveLength(3);
});

test("only Enter and a click pick, other keys don't", async () => {
  await openHome();
  await userEvent.type(search(), "silva{ArrowDown}{Alt>}{ArrowUp}{/Alt}");
  expect(search().value).toBe("silva");
});

test("a sign that is no letter doesn't count as a search", async () => {
  await openHome();
  await userEvent.type(search(), "-");
  expect(document.querySelector(".pitch").className).toBe("pitch");
});

test("Try again after a missing player list says that it is loading", async () => {
  const backend = await openHomeWithoutPlayers();
  backend.change({ "/api/players": () => new Promise(() => {}) });
  await userEvent.click(button("Try again"));
  expect(search().placeholder).toBe("Loading players");
  expect(screen.queryByText("The player list is missing. Set the stats yourself.")).toBeNull();
});

async function openHomeWithoutPlayers() {
  const backend = useBackend({ "/api/players": refused });
  render(<App />);
  await screen.findByRole("button", { name: "Try again" });
  return backend;
}

test("a player that fails keeps the old stats, and Try again leads to the new ones", async () => {
  const backend = await openHome({ "/api/players/4": failure(500, "server_error", "Broken.") });
  await userEvent.type(search(), "saka{Enter}");
  await screen.findAllByText("17 of 17");
  await userEvent.click(button("FootStatsEval"));
  await userEvent.type(search(), "palmer{Enter}");
  await screen.findByRole("button", { name: "Try again" });
  await openStats();
  expect(chosenName().value).toBe("Bukayo Saka");
  expect(screen.getAllByText("17 of 17").length).toBeGreaterThan(0);

  await userEvent.click(button("FootStatsEval"));
  let answer;
  backend.change({ "/api/players/4": () => new Promise((resolve) => { answer = resolve; }) });
  await userEvent.click(button("Try again"));
  expect(notice().textContent).toBe("");
  expect(document.activeElement).toBe(screen.getByRole("tabpanel", { name: "Value" }));
  expect(screen.queryByText("No prediction yet")).toBeNull();
  await openStats();
  expect(screen.getByText("Loading Cole Palmer's stats")).toBeTruthy();
  await act(async () => answer(new Response(JSON.stringify({ ...SAKA, id: 4, name: "Cole Palmer" }))));
  expect(chosenName().value).toBe("Cole Palmer");
});

test("after Try again on the Stats slide, the arrow keys still stay on the tabs", async () => {
  const backend = await openHome({ "/api/players/3": failure(500, "server_error", "Broken.") });
  await userEvent.type(search(), "saka{Enter}");
  await screen.findByRole("button", { name: "Try again" });
  await openStats();
  backend.change({ "/api/players/3": json(SAKA) });
  await userEvent.click(button("Try again"));
  expect(document.activeElement).toBe(screen.getByRole("tabpanel", { name: "Stats" }));
  await userEvent.click(screen.getByRole("tab", { name: "Stats" }));
  await userEvent.keyboard("{ArrowRight}");
  expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Value" }));
});

test("Back skips the slides in between", async () => {
  await openHome();
  await userEvent.click(button("Set the stats yourself"));
  const pages = window.history.length;
  for (const slide of ["Value", "Similar", "Why"]) await userEvent.click(screen.getByRole("tab", { name: slide }));
  expect(window.history.length).toBe(pages);
});

test("with stats set, a long list still says that it is cut", async () => {
  const many = Array.from({ length: 80 }, (_, id) => ({ ...PLAYERS[0], id: id + 100, name: `Player ${id}`, search_name: `player ${id}` }));
  await openHome({ "/api/players": json([...PLAYERS, ...many]) });
  await userEvent.type(search(), "saka{Enter}");
  await screen.findAllByText("17 of 17");
  await userEvent.click(button("FootStatsEval"));
  await userEvent.type(search(), "player");
  expect(screen.getByText("80 players found. These are the first 50.")).toBeTruthy();
  expect(screen.getByText("Picking a player replaces the stats you have set.")).toBeTruthy();
});

test("a sign without a letter starts no search", async () => {
  await openHome();
  await userEvent.type(search(), "!");
  expect(search().getAttribute("aria-expanded")).toBe("false");
  expect(document.body.textContent).not.toContain("is not in our list");
});
