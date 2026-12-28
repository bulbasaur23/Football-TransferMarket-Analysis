import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { expect, test, vi } from "vitest";
import App from "../App.jsx";
import { COMMAND, GROUPS, groupTitle, INPUT_NAMES } from "../text.js";
import { failure, json, nothingThere, PLAYERS, refused, useBackend } from "./backend.js";
import options from "./options.json";

const tab = (name) => screen.getByRole("tab", { name });
const notice = () => document.querySelector(".wrap[role=alert]");
const button = (name) => screen.getByRole("button", { name });

async function openSite(answers) {
  const backend = useBackend(answers);
  render(<StrictMode><App /></StrictMode>);
  await userEvent.click(button("Set the stats yourself"));
  await screen.findAllByText("0 of 17");
  return backend;
}

async function openBrokenSite(answers) {
  const backend = useBackend(answers);
  render(<StrictMode><App /></StrictMode>);
  await userEvent.click(button("Set the stats yourself"));
  await screen.findByRole("button", { name: "Try again" });
  return backend;
}

test("the page shows its name, four slides and all 17 inputs", async () => {
  await openSite();
  expect(screen.getByText("FootStatsEval")).toBeTruthy();
  expect(screen.getAllByRole("tab").map((item) => item.textContent)).toEqual(["Stats", "Value", "Similar", "Why"]);
  const stats = screen.getByRole("tabpanel", { name: "Stats" });
  for (const group of GROUPS) {
    await userEvent.click(within(stats).getByRole("button", { name: new RegExp(`^${group.title}`) }));
    expect(within(stats).getByRole("heading", { name: groupTitle(group) })).toBeTruthy();
    for (const key of group.inputs) expect(within(stats).getByText(INPUT_NAMES[key])).toBeTruthy();
  }
  expect(screen.getByText("Set all 17 stats to get a prediction.")).toBeTruthy();
  expect(button("See the value").getAttribute("aria-disabled")).toBe("true");
  expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
  expect(notice().textContent).toBe("");
});

test("while the page loads, it says so and offers nothing to set", async () => {
  useBackend({ "/api/options": () => new Promise(() => {}) });
  render(<App />);
  await userEvent.click(button("Set the stats yourself"));
  expect(screen.getAllByText("Loading").length).toBeGreaterThan(0);
  expect(screen.queryByText("Set all 17 stats to get a prediction.")).toBeNull();
  expect(screen.queryByPlaceholderText("Not set")).toBeNull();
  expect(notice().textContent).toBe("");
});

test("only the chosen slide is on the page", async () => {
  await openSite();
  await userEvent.click(tab("Similar"));
  expect(tab("Similar").getAttribute("aria-selected")).toBe("true");
  expect(tab("Stats").getAttribute("aria-selected")).toBe("false");
  const shown = screen.getAllByRole("tabpanel");
  expect(shown).toHaveLength(1);
  expect(shown[0].id).toBe(tab("Similar").getAttribute("aria-controls"));
  expect(within(shown[0]).getByRole("heading", { name: "Five similar players go here" })).toBeTruthy();
  expect(within(shown[0]).getByText("Pick a player, or set all 17 stats.")).toBeTruthy();
  expect(document.getElementById("stats").textContent).toBe(""); // hidden slides hold nothing at all
});

test("arrow keys move between the slides, and Tab stops only once", async () => {
  await openSite();
  document.activeElement.blur();
  await userEvent.tab(); // the site name
  await userEvent.tab();
  expect(document.activeElement).toBe(tab("Stats"));
  for (const [key, name] of [
    ["ArrowRight", "Value"], ["ArrowRight", "Similar"], ["ArrowLeft", "Value"], ["End", "Why"],
    ["ArrowRight", "Stats"], ["ArrowLeft", "Why"], ["Home", "Stats"],
  ]) {
    await userEvent.keyboard(`{${key}}`);
    expect(document.activeElement).toBe(tab(name));
    expect(tab(name).getAttribute("aria-selected")).toBe("true");
  }
  expect(screen.getAllByRole("tab").filter((item) => item.tabIndex === 0)).toEqual([tab("Stats")]);
});

test("Back and Go to stats move the reader along", async () => {
  await openSite();
  await userEvent.click(tab("Why"));
  await userEvent.click(button("Back"));
  expect(document.activeElement).toBe(screen.getByRole("tabpanel", { name: "Similar" }));
  await userEvent.click(button("Go to stats"));
  expect(document.activeElement).toBe(screen.getByRole("tabpanel", { name: "Stats" }));
});

test("See the value does nothing while stats are missing", async () => {
  await openSite();
  await userEvent.click(button("See the value"));
  expect(tab("Stats").getAttribute("aria-selected")).toBe("true");
});

test.each([["nothing answers", refused], ["Vite answers for it", nothingThere]])(
  "a backend that isn't running is explained when %s", async (_, answer) => {
    const backend = await openBrokenSite({ "/api/options": answer, "/api/players": answer });
    const alert = notice();
    expect(alert.textContent).toContain("The backend isn't running. Start it in the project folder, then try again.");
    expect(within(alert).getByText(COMMAND)).toBeTruthy();
    expect(screen.queryByPlaceholderText("Not set")).toBeNull();
    await userEvent.click(tab("Stats"));
    expect(document.querySelector("#about-player").textContent).toBe("The backend has to run first.");
    await userEvent.click(tab("Value"));
    expect(screen.getByText("The backend has to run first.")).toBeTruthy();

    await userEvent.click(button("Try again")); // still off
    await screen.findByRole("button", { name: "Try again" });
    expect(document.activeElement).toBe(screen.getByRole("tabpanel", { name: "Value" }));

    backend.change({ "/api/options": json(options), "/api/players": json(PLAYERS) });
    await userEvent.click(button("Try again"));
    await screen.findByText("Pick a player, or set all 17 stats.");
    expect(notice().textContent).toBe("");
  });

test("the start command can be copied", async () => {
  const user = userEvent.setup(); // brings its own clipboard
  await openBrokenSite({ "/api/options": refused });
  await user.click(button("Copy command"));
  expect(await navigator.clipboard.readText()).toBe(COMMAND);
  expect(button("Copied")).toBeTruthy();
});

test("without a clipboard, the copy button stays and nothing breaks", async () => {
  const user = userEvent.setup();
  await openBrokenSite({ "/api/options": refused });
  vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("not allowed"));
  await user.click(button("Copy command"));
  expect(button("Copy command")).toBeTruthy();
});

test("without the player list, the stats can still be set", async () => {
  await openSite({ "/api/players": refused });
  const alert = notice();
  expect(alert.textContent).toContain("The player list didn't load. You can still set the stats yourself.");
  expect(within(alert).queryByText(COMMAND)).toBeNull();
  expect(screen.getAllByPlaceholderText("Not set").length).toBeGreaterThan(0);
});

test("a server error is not called a stopped backend", async () => {
  await openBrokenSite({ "/api/options": failure(500, "server_error", "Something went wrong.") });
  expect(notice().textContent).toContain("Something went wrong on the server. Your stats are safe. Please try again.");
  expect(screen.queryByText(COMMAND)).toBeNull();
});

test("Try again never hides a form that has already loaded", async () => {
  const backend = await openSite({ "/api/players": refused });
  backend.change({ "/api/options": refused });
  await userEvent.click(button("Try again"));
  await screen.findByText("The backend isn't running.");
  expect(screen.getAllByPlaceholderText("Not set")).toHaveLength(6);
  backend.change({ "/api/options": json(options), "/api/players": json(PLAYERS) });
  await userEvent.click(button("Try again"));
  await waitFor(() => expect(notice().textContent).toBe(""));
  expect(screen.getAllByPlaceholderText("Not set")).toHaveLength(6);
});

test("a late answer to an older question changes nothing", async () => {
  // StrictMode asks twice. The first question fails, but only after the second was answered.
  let failLate;
  let asked = 0;
  await openSite({
    "/api/options": () => (asked++ ? json(options)() : new Promise((_, reject) => { failLate = reject; })),
  });
  await act(async () => failLate(new TypeError("Failed to fetch")));
  expect(notice().textContent).toBe("");
  expect(screen.getAllByPlaceholderText("Not set")).toHaveLength(6);
});

test("the browser's own shortcuts still work on a tab", async () => {
  await openSite();
  await userEvent.click(tab("Value"));
  const allowed = fireEvent.keyDown(tab("Value"), { key: "ArrowLeft", altKey: true }); // Back in the browser
  expect(allowed).toBe(true);
  expect(tab("Value").getAttribute("aria-selected")).toBe("true");
});

test("a new slide starts at the top", async () => {
  await openSite();
  const scrollTo = vi.spyOn(window, "scrollTo");
  await userEvent.click(tab("Why"));
  expect(scrollTo).toHaveBeenCalledWith(0, 0);
  scrollTo.mockRestore();
});
