import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { expect, test, vi } from "vitest";
import App from "../App.jsx";
import { GROUPS } from "../text.js";
import { failure, inForm, json, noAnswer, SAKA, useBackend } from "./backend.js";

const button = (name) => screen.getByRole("button", { name });
const box = (name) => inForm("textbox", name);
const slider = (name) => inForm("slider", name);
const list = (name) => inForm("combobox", name);
const drag = (name, position) => fireEvent.change(slider(name), { target: { value: String(position) } });
const field = (name) => slider(name).closest(".field");
const group = (title) => button(new RegExp(`^${title}`));
const openStats = () => userEvent.click(screen.getByRole("tab", { name: "Stats" }));
const message = () => document.querySelector(".message").textContent;

async function openForm(answers) {
  const backend = useBackend(answers);
  render(<StrictMode><App /></StrictMode>);
  await userEvent.click(button("Set the stats yourself"));
  await screen.findAllByText("0 of 17");
  return backend;
}

/** Predictions have their own tests, so here the backend never answers them. */
async function openSaka(answers) {
  const backend = useBackend({ "/api/predict": noAnswer, ...answers });
  render(<StrictMode><App /></StrictMode>);
  await waitFor(() => expect(screen.getByRole("combobox").disabled).toBe(false));
  await userEvent.type(screen.getByRole("combobox"), "saka{Enter}");
  await screen.findAllByText("17 of 17");
  await openStats();
  return backend;
}

async function write(name, text) {
  await userEvent.clear(box(name));
  await userEvent.type(box(name), `${text}{Enter}`);
}

test("nothing is set at the start: 15 sliders with number boxes and two lists", async () => {
  await openForm();
  let sliders = 0;
  for (const { title } of GROUPS) {
    await userEvent.click(group(title));
    for (const each of screen.getAllByRole("textbox")) expect(each.value).toBe("");
    for (const each of screen.getAllByRole("slider")) expect(each.getAttribute("aria-valuetext")).toBe("Not set");
    expect(screen.getAllByPlaceholderText("Not set")).toHaveLength(screen.getAllByRole("slider").length);
    sliders += screen.getAllByRole("slider").length;
  }
  expect(sliders).toBe(15);
  expect(list("Position").selectedOptions[0].textContent).toBe("Choose");
  expect(list("League").options).toHaveLength(6);
  expect(screen.getByText("Half of all players are in this range")).toBeTruthy();
});

test("a typed number moves the slider, and dragging changes the number", async () => {
  await openForm();
  await write("Goals", "0.8");
  expect(slider("Goals").value).toBe("0.5");
  expect(slider("Goals").getAttribute("aria-valuetext")).toBe("0.80");
  expect(screen.getAllByText("1 of 17").length).toBeGreaterThan(0);
  drag("Age", 1);
  expect(box("Age").value).toBe("43");
  expect(screen.getAllByText("2 of 17").length).toBeGreaterThan(0);
});

test("zero is a number, not the same as not set", async () => {
  await openForm();
  await write("Goals", "0");
  expect(box("Goals").value).toBe("0.00");
  expect(screen.getAllByText("1 of 17").length).toBeGreaterThan(0);
  await userEvent.click(slider("Assists")); // a click at the very start of the slider changes nothing the browser would report
  expect(box("Assists").value).toBe("0.00");
  expect(screen.getAllByText("2 of 17").length).toBeGreaterThan(0);
});

test("an emptied box is not set again", async () => {
  await openSaka();
  await userEvent.clear(box("Goals"));
  await userEvent.tab();
  expect(slider("Goals").getAttribute("aria-valuetext")).toBe("Not set");
  expect(screen.getAllByText("16 of 17").length).toBeGreaterThan(0);
  expect(screen.getByText("Goals: not set, really 0.28")).toBeTruthy();
  expect(screen.getByText("Still needed: goals.")).toBeTruthy();
});

test("a number counts when the box is left, and Escape brings the old one back", async () => {
  await openForm();
  await userEvent.type(box("Age"), "24");
  expect(slider("Age").getAttribute("aria-valuetext")).toBe("Not set");
  await userEvent.tab();
  expect(slider("Age").getAttribute("aria-valuetext")).toBe("24");
  await userEvent.clear(box("Age"));
  await userEvent.type(box("Age"), "30{Escape}");
  expect(box("Age").value).toBe("24");
  await userEvent.tab();
  expect(slider("Age").getAttribute("aria-valuetext")).toBe("24");
});

test("just visiting a box changes nothing", async () => {
  await openSaka();
  await userEvent.click(box("Value last year"));
  await userEvent.tab();
  expect(box("Value last year").value).toBe("€150m");
  expect(screen.getByText("Arsenal, winger, 24 years old. Stats from the year to June 2026.")).toBeTruthy();
});

test("the keyboard moves a slider", async () => {
  await openSaka();
  slider("Goals").focus();
  await userEvent.keyboard("{ArrowRight}{ArrowRight}");
  expect(box("Goals").value).toBe("0.30");
  await userEvent.keyboard("{PageUp}");
  expect(box("Goals").value).toBe("0.40");
  await userEvent.keyboard("{Home}");
  expect(box("Goals").value).toBe("0.00");
  await userEvent.keyboard("{End}");
  expect(box("Goals").value).toBe("1.09");
  expect(message()).toBe("Goals can't be higher than shots on target (1.09).");
});

test("a number that can't be right moves to the nearest one and says why", async () => {
  await openSaka();
  await write("Goals", "1.5");
  expect(box("Goals").value).toBe("1.09");
  expect(message()).toBe("Goals can't be higher than shots on target (1.09).");
  expect(box("Goals").getAttribute("aria-invalid")).toBeNull(); // the number is fine now
  await write("Goals", "0.5");
  expect(message()).toBe("");
});

test("text that is no number is refused, and the old number comes back", async () => {
  await openSaka();
  await write("Goals", "many");
  expect(box("Goals").value).toBe("0.28");
  expect(message()).toBe("Please type a number.");
  drag("Age", 0);
  expect(message()).toBe("");
});

test("changes to a real player are named, and a mark stays at the real number", async () => {
  await openSaka();
  expect(field("Goals").querySelector(".real")).toBeNull();
  await write("Goals", "0.5");
  expect(screen.getByText("Goals: 0.50, really 0.28")).toBeTruthy();
  expect(field("Goals").className).toContain("changed");
  expect(Number(field("Goals").querySelector(".slider").style.getPropertyValue("--real"))).toBeCloseTo(0.28 / 1.6);
  await userEvent.selectOptions(list("Position"), "striker");
  expect(screen.getByText("2 changes: goals and position")).toBeTruthy();
  expect(screen.getByText("Half of all strikers are in this range")).toBeTruthy();
  await write("Goals", "0.28");
  expect(screen.getByText("Position: striker, really winger")).toBeTruthy();
  expect(field("Goals").className).not.toContain("changed");
  await userEvent.selectOptions(list("Position"), "winger");
  expect(screen.getByText("Arsenal, winger, 24 years old. Stats from the year to June 2026.")).toBeTruthy();
});

test("without a player there is nothing to compare with", async () => {
  await openForm();
  await write("Goals", "0.5");
  expect(document.querySelector(".changed")).toBeNull();
  expect(screen.queryByText(/really/)).toBeNull();
});

test("the typical range follows the position", async () => {
  await openForm();
  const range = () => field("Goals").querySelector(".slider").style.getPropertyValue("--high");
  expect(Number(range())).toBeCloseTo(0.2 / 1.6);
  await userEvent.selectOptions(list("Position"), "striker");
  expect(Number(range())).toBeCloseTo(0.5 / 1.6);
});

test("a league that makes the minutes impossible is marked until it is fixed", async () => {
  await openSaka();
  await write("Matches", "38");
  await write("Minutes", "3300");
  await userEvent.selectOptions(list("League"), "bundesliga");
  const text = "This league has 34 matches, so minutes can't be higher than 3,060.";
  expect(document.querySelector(".clash[role=alert]").textContent).toBe(text);
  expect(box("Minutes").value).toBe("3,300"); // nothing changes behind the visitor's back
  expect(box("Minutes").getAttribute("aria-invalid")).toBe("true");
  expect(screen.getByText("Fix the minutes first.")).toBeTruthy();
  await write("Minutes", "3000");
  expect(document.querySelector(".clash[role=alert]").textContent).toBe("");
  expect(box("Minutes").getAttribute("aria-invalid")).toBeNull();
});

test("every input explains itself", async () => {
  await openForm();
  const described = (control) => document.getElementById(control.getAttribute("aria-describedby").split(" ")[0]).textContent;
  expect(described(box("Goals"))).toBe("Goals for every 90 minutes played, penalties included.");
  expect(described(list("League"))).toBe("The league the player played in. After a move, the one with the most minutes.");
});

test("changed stats stay when another slide opens", async () => {
  await openSaka();
  await write("Goals", "0.5");
  await userEvent.click(screen.getByRole("tab", { name: "Why" }));
  await userEvent.click(screen.getByRole("tab", { name: "Stats" }));
  expect(box("Goals").value).toBe("0.50");
  expect(screen.getByText("Goals: 0.50, really 0.28")).toBeTruthy();
});

test("a number that is still being typed counts when another slide opens", async () => {
  await openSaka();
  await userEvent.clear(box("Goals"));
  await userEvent.type(box("Goals"), "0.5");
  await userEvent.click(screen.getByRole("tab", { name: "Why" }));
  await userEvent.click(screen.getByRole("tab", { name: "Stats" }));
  expect(box("Goals").value).toBe("0.50");
});

test("a failed player leaves changed stats alone, a loaded one replaces them", async () => {
  const backend = await openSaka({ "/api/players/4": failure(500, "server_error", "Broken.") });
  await write("Goals", "0.5");
  await userEvent.click(button("FootStatsEval"));
  await userEvent.type(screen.getByRole("combobox"), "palmer{Enter}");
  await openStats();
  await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
  await screen.findByRole("button", { name: "Try again" });
  expect(box("Goals").value).toBe("0.50");
  backend.change({ "/api/players/4": json({ ...SAKA, id: 4, name: "Cole Palmer", inputs: { ...SAKA.inputs, goals_per_90: 0.4 } }) });
  await userEvent.click(button("Try again"));
  await waitFor(() => expect(box("Goals").value).toBe("0.40"));
  expect(document.querySelector(".changed")).toBeNull();
});

test("a clash doesn't hide what happened to another number", async () => {
  await openSaka();
  await write("Matches", "38");
  await write("Minutes", "3300");
  await userEvent.selectOptions(list("League"), "bundesliga");
  await write("Minutes", "abc");
  const texts = field("Minutes").querySelector(".field-message").textContent;
  expect(texts).toContain("Please type a number.");
  expect(texts).toContain("This league has 34 matches");
  await write("Goals", "1.5");
  expect(message()).toBe("Goals can't be higher than shots on target (1.09).");
  expect(document.querySelector(".clash[role=alert]").textContent).toContain("This league has 34 matches");
});

test("a typed number counts before a click on a slider does", async () => {
  await openSaka();
  await userEvent.clear(box("Goals"));
  await userEvent.type(box("Goals"), "0.5");
  fireEvent.pointerDown(slider("Goals")); // a browser reports the slider's change before the box is left
  drag("Goals", 0.4);
  fireEvent.blur(box("Goals"));
  expect(box("Goals").value).toBe("0.64");

  await userEvent.clear(box("Shots on target"));
  await userEvent.type(box("Shots on target"), "2");
  fireEvent.pointerDown(slider("Goals"));
  drag("Goals", 0.9);
  expect(box("Shots on target").value).toBe("2.00");
  expect(box("Goals").value).toBe("1.44");
});

test("a click into the box itself doesn't end the typing", async () => {
  await openSaka();
  await userEvent.clear(box("Goals"));
  await userEvent.type(box("Goals"), "0.");
  await userEvent.click(box("Goals"));
  expect(box("Goals").value).toBe("0.");
});

test("the same mistake is announced every time", async () => {
  await openSaka();
  await write("Goals", "abc");
  const first = document.querySelector(".message[role=status]").firstChild;
  await write("Goals", "abc");
  expect(message()).toBe("Please type a number.");
  expect(document.querySelector(".message[role=status]").firstChild).not.toBe(first); // a new element is read out again
});

test("a message belongs to its input: seen below it on a phone, read out once", async () => {
  await openSaka();
  const scrolled = vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => {});
  await write("Goals", "1.5");
  const below = field("Goals").querySelector(".field-message");
  expect(below.textContent).toBe("Goals can't be higher than shots on target (1.09).");
  expect(below.getAttribute("aria-hidden")).toBe("true");
  expect(scrolled.mock.contexts).toContain(field("Goals"));
  scrolled.mockRestore();
});

test("screen readers hear amounts in words, and which number is wrong", async () => {
  await openSaka();
  expect(slider("Value last year").getAttribute("aria-valuetext")).toBe("150 million euros");
  expect(slider("Goals").getAttribute("aria-describedby")).toBe("goals_per_90-help");
  await write("Matches", "38");
  await write("Minutes", "3300");
  await userEvent.selectOptions(list("League"), "bundesliga");
  for (const control of [box("Minutes"), slider("Minutes")]) {
    expect(control.getAttribute("aria-invalid")).toBe("true");
    expect(control.getAttribute("aria-describedby")).toBe("minutes-help clash");
  }
});

test("shortcuts of the browser still work on a slider", async () => {
  await openSaka();
  expect(fireEvent.keyDown(slider("Goals"), { key: "ArrowLeft", altKey: true })).toBe(true); // not blocked
  expect(box("Goals").value).toBe("0.28");
});

test("a message goes away when another player's stats arrive", async () => {
  const backend = await openSaka({ "/api/players/4": failure(500, "server_error", "Broken.") });
  await userEvent.click(button("FootStatsEval"));
  await userEvent.type(screen.getByRole("combobox"), "palmer{Enter}");
  await openStats();
  await screen.findByRole("button", { name: "Try again" });
  await write("Goals", "abc");
  expect(message()).toBe("Please type a number.");
  backend.change({ "/api/players/4": json({ ...SAKA, id: 4, name: "Cole Palmer" }) });
  await userEvent.click(button("Try again"));
  await screen.findByDisplayValue("Cole Palmer");
  await waitFor(() => expect(message()).toBe(""));
});

test("moving another slider doesn't hide why the typed number changed", async () => {
  await openSaka();
  await userEvent.clear(box("Goals"));
  await userEvent.type(box("Goals"), "5");
  fireEvent.pointerDown(slider("Assists"));
  for (const place of [0.5, 0.55, 0.6]) drag("Assists", place); // one drag reports many changes
  fireEvent.blur(box("Goals"));
  expect(box("Goals").value).toBe("1.09");
  expect(box("Assists").value).toBe("0.54");
  expect(message()).toBe("Goals can't be higher than shots on target (1.09).");
  drag("Crosses", 0.5);
  expect(message()).toBe("");
});

test("touching the form doesn't end the typing", async () => {
  await openSaka();
  await userEvent.clear(box("Shots"));
  await userEvent.type(box("Shots"), "4.");
  fireEvent.pointerDown(screen.getByText("Fouls won"));
  fireEvent.pointerDown(slider("Assists"));
  expect(box("Shots").value).toBe("4."); // nothing may move on the page before the finger is up
});

test("a finger that scrolls the page sets nothing, even if it started on a slider", async () => {
  await openSaka();
  await userEvent.clear(box("Shots"));
  await userEvent.type(box("Shots"), "4.");
  fireEvent.pointerDown(slider("Assists"));
  drag("Assists", 0.9); // the browser moves the slider first
  fireEvent.pointerCancel(slider("Assists")); // and then notices that the finger scrolls
  expect(box("Assists").value).toBe("0.20");
  expect(box("Shots").value).toBe("4.");
  expect(document.querySelector(".changed")).toBeNull();
});

test("an input scrolls into view when the keyboard reaches it", async () => {
  await openSaka();
  const scrolled = vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => {});
  box("Goals").focus();
  await userEvent.tab();
  await userEvent.tab();
  expect(scrolled.mock.contexts).toContain(field("Assists"));
  scrolled.mockClear();
  drag("Crosses", 0.5);
  expect(scrolled).not.toHaveBeenCalled();
  drag("Shots", 0); // no focus here, only a message
  expect(scrolled.mock.contexts).toContain(field("Shots"));
  scrolled.mockRestore();
});

// The four groups

test("one group of stats is shown at a time", async () => {
  await openSaka();
  expect(group("Attacking").getAttribute("aria-pressed")).toBe("true");
  expect(screen.getAllByRole("slider").map((each) => each.getAttribute("aria-label")))
    .toEqual(["Goals", "Assists", "Shots", "Shots on target", "Crosses", "Fouls won"]);
  await userEvent.click(group("Defending"));
  expect(group("Defending").getAttribute("aria-pressed")).toBe("true");
  expect(group("Attacking").getAttribute("aria-pressed")).toBe("false");
  expect(screen.getAllByRole("slider").map((each) => each.getAttribute("aria-label"))).toEqual(["Interceptions", "Tackles won"]);
  expect(screen.getByRole("heading", { name: "Defending, per 90 minutes" })).toBeTruthy();
});

test("each group says what is in it, what is missing, and what was changed", async () => {
  await openForm();
  expect(group("Attacking").textContent).toBe("Attacking per 90 minutes, 0 of 6 set");
  await write("Goals", "0.5");
  expect(group("Attacking").textContent).toBe("Attacking per 90 minutes, 1 of 6 set");
  expect(group("Defending").textContent).toBe("Defending per 90 minutes, 0 of 2 set");
  await userEvent.type(screen.getByRole("combobox", { name: "Find a player, optional" }), "{Control>}a{/Control}saka{Enter}");
  await waitFor(() => expect(group("Attacking").textContent).toBe("Attacking per 90 minutes"));
  await write("Goals", "0.5");
  expect(group("Attacking").textContent).toBe("Attacking per 90 minutes, 1 changed");
  await write("Matches", "38");
  await write("Starts", "30");
  expect(group("Playing time").textContent).toBe("Playing time 2 changed");
});

test("a wrong number in another group is easy to find", async () => {
  await openSaka();
  await write("Matches", "38");
  await write("Minutes", "3300");
  await userEvent.selectOptions(list("League"), "bundesliga");
  expect(group("The player").getAttribute("aria-pressed")).toBe("true"); // the page doesn't jump away
  expect(group("Playing time").textContent).toBe("Playing time Fix the minutes");
  const alert = document.querySelector(".clash[role=alert]");
  expect(alert.textContent).toContain("This league has 34 matches");
  expect(alert.className).toContain("elsewhere"); // so a phone shows it too, although its input isn't on the page
  await userEvent.click(button("See the value"));
  expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Minutes" }));
  expect(document.querySelector(".clash[role=alert]").className).not.toContain("elsewhere");
});

test("a number that is still being typed counts when another group opens", async () => {
  await openSaka();
  await userEvent.clear(box("Goals"));
  await userEvent.type(box("Goals"), "5");
  await userEvent.click(group("Defending"));
  expect(message()).toBe("Goals can't be higher than shots on target (1.09).");
  expect(document.querySelector(".message").className).toContain("elsewhere");
  await userEvent.click(group("Attacking"));
  expect(box("Goals").value).toBe("1.09");
  await userEvent.clear(box("Goals"));
  await userEvent.type(box("Goals"), "0.5");
  fireEvent.click(group("Defending")); // some browsers don't report that the box was left
  expect(box("Goals").value).toBe("0.50");
});

test("the open group stays when another slide opens, and Clear starts with the first one", async () => {
  await openSaka();
  await userEvent.click(group("Playing time"));
  await userEvent.click(screen.getByRole("tab", { name: "Why" }));
  await openStats();
  expect(group("Playing time").getAttribute("aria-pressed")).toBe("true");
  await userEvent.click(button("Clear"));
  expect(group("Attacking").getAttribute("aria-pressed")).toBe("true");
});

test("leaving a box doesn't scroll the page, so a tap on something else still lands", async () => {
  await openSaka();
  const scrolled = vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => {});
  await userEvent.clear(box("Crosses"));
  await userEvent.type(box("Crosses"), "999");
  scrolled.mockClear(); // the box itself may have scrolled into view
  fireEvent.blur(box("Crosses"));
  expect(field("Crosses").querySelector(".field-message").textContent).toContain("The highest possible is");
  expect(scrolled).not.toHaveBeenCalled();
  await userEvent.clear(box("Crosses"));
  await userEvent.type(box("Crosses"), "999");
  scrolled.mockClear();
  drag("Assists", 0.5); // the message is about crosses, but the finger is somewhere else
  expect(scrolled).not.toHaveBeenCalled();
  scrolled.mockRestore();
});

test("a message about a stat in another group names the stat", async () => {
  await openSaka();
  await userEvent.clear(box("Crosses"));
  await userEvent.type(box("Crosses"), "999");
  await userEvent.click(group("The player"));
  expect(message()).toMatch(/^Crosses: The highest possible is /);
  await userEvent.click(group("Attacking"));
  expect(message()).toMatch(/^The highest possible is /);
  await userEvent.clear(box("Crosses"));
  await userEvent.type(box("Crosses"), "many");
  await userEvent.click(group("The player"));
  expect(message()).toBe("Crosses: Please type a number.");
});

test("See the value goes to the stat that the page asks to fix", async () => {
  await openSaka();
  await write("Matches", "38");
  await write("Minutes", "3300");
  await userEvent.selectOptions(list("League"), "bundesliga");
  await userEvent.clear(box("Age"));
  await userEvent.tab();
  expect(screen.getByText("Fix the minutes first.")).toBeTruthy();
  await userEvent.click(button("See the value"));
  expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Minutes" }));
});
