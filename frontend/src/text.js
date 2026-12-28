// Every word on the website, apart from what the backend sends. The approved wording is in design/DESIGN.md.
// Amounts, dates and numbers arrive here already written as text.

import { joinWords, lowerFirst } from "./format.js";

export const SITE_NAME = "FootStatsEval";
export const COMMAND = String.raw`.venv\Scripts\python.exe -m uvicorn backend.api.main:app`;

// Slides. "next" is the button that leads to the slide after it.
export const SLIDES = [
  { id: "stats", name: "Stats", next: "See the value" },
  {
    id: "value", name: "Value", next: "See similar players",
    emptyTitle: "The predicted value goes here",
    emptyText: "You'll see the value, its usual range and a label when the player is real.",
  },
  {
    id: "similar", name: "Similar", next: "See why",
    emptyTitle: "Five similar players go here",
    emptyText: "You'll see who plays most like this, and compare their stats side by side.",
  },
  {
    id: "why", name: "Why",
    emptyTitle: "The reasons go here",
    emptyText: "You'll see which stats push the predicted value up or down.",
  },
];

// Inputs, in reading order. The Stats slide shows one group at a time. "unit" or "about" stands below its title.
export const GROUPS = [
  {
    title: "Attacking",
    unit: "per 90 minutes",
    inputs: ["goals_per_90", "assists_per_90", "shots_per_90", "shots_on_target_per_90", "crosses_per_90", "fouls_won_per_90"],
  },
  {
    title: "Defending",
    unit: "per 90 minutes",
    inputs: ["interceptions_per_90", "tackles_won_per_90"],
  },
  {
    title: "Playing time",
    about: "matches, starts, minutes",
    inputs: ["matches", "starts", "minutes", "team_points_per_match"],
  },
  {
    title: "The player",
    about: "position, age, earlier values",
    inputs: ["position", "league", "age", "previous_value_eur", "mid_season_value_eur"],
  },
];
export const ALL_INPUTS = GROUPS.flatMap((group) => group.inputs);
export const groupOf = (input) => GROUPS.findIndex((group) => group.inputs.includes(input));
export const groupTitle = ({ title, unit }) => (unit ? `${title}, ${unit}` : title);
export const STATS = ALL_INPUTS.filter((key) => key.endsWith("_per_90"));

export const INPUT_NAMES = {
  goals_per_90: "Goals",
  assists_per_90: "Assists",
  shots_per_90: "Shots",
  shots_on_target_per_90: "Shots on target",
  crosses_per_90: "Crosses",
  fouls_won_per_90: "Fouls won",
  interceptions_per_90: "Interceptions",
  tackles_won_per_90: "Tackles won",
  matches: "Matches",
  starts: "Starts",
  minutes: "Minutes",
  team_points_per_match: "Team points",
  position: "Position",
  league: "League",
  age: "Age",
  previous_value_eur: "Value last year",
  mid_season_value_eur: "Value mid-season",
};

export const POSITIONS = {
  centre_back: { one: "centre-back", many: "centre-backs" },
  full_back: { one: "full-back", many: "full-backs" },
  midfielder: { one: "midfielder", many: "midfielders" },
  winger: { one: "winger", many: "wingers" },
  striker: { one: "striker", many: "strikers" },
};

// Opening page
export const HOME = {
  title: "What is a player worth?",
  ownStats: "Set the stats yourself",
  caption: (players) =>
    `Each dot is one of our ${players.toLocaleString("en-GB")} players, placed by position. The exact spot is random.`,
};

// Problems with the backend. A visitor to the online website can't start it, so the words are different there.
export function wordsAboutBackend(online) {
  if (online) {
    return {
      backend_off: { title: "The website isn't answering.", text: "It may be waking up. Wait a minute, then try again." },
      backend_stopped: { title: "The website stopped answering.", text: "Your stats are safe. Wait a minute, then try again." },
      noAnswer: "The website isn't answering.",
    };
  }
  return {
    backend_off: { title: "The backend isn't running.", text: "Start it in the project folder, then try again.", showCommand: true },
    backend_stopped: { title: "The backend stopped answering.", text: "Your stats are safe. Start it again, then try again.", showCommand: true },
    noAnswer: "The backend has to run first.",
  };
}

const { noAnswer, ...BACKEND_NOTICES } = wordsAboutBackend(import.meta.env.PROD); // only the online website is a built one

export const NOTICES = {
  ...BACKEND_NOTICES,
  list_missing: { title: "The player list didn't load.", text: "You can still set the stats yourself." },
  player_missing: { title: (player) => `${player}'s stats didn't load.`, text: "Your own stats haven't changed." },
  server_error: { title: "Something went wrong on the server.", text: "Your stats are safe. Please try again." },
};

export const BUTTONS = {
  back: "Back",
  copy: "Copy command",
  copied: "Copied",
  toStats: "Go to stats",
  tryAgain: "Try again",
};

export const PAGE = {
  footer: "Next and previous slide",
  loading: "Loading",
  notSet: "Not set",
  slides: "Slides",
  statsSet: "Stats set",
  statGroups: "Groups of stats",
  statsTitle: "Set the stats",
};

export const EMPTY = {
  backendOff: noAnswer,
  nothingSet: "Pick a player, or set all 17 stats.",
  serverError: "The server had a problem.",
  workingOut: "Working out the value",
  noPrediction: "No prediction yet",
};

export const setCount = (set) => `${set} of ${ALL_INPUTS.length}`;

// Setting the stats
const PERIOD = "the year to June 2026";
const NOT_FOUND =
  "A shorter name or another spelling may help. " +
  `The list has outfield players from the top five leagues with at least 900 minutes in ${PERIOD}.`;
const inputName = (key) => lowerFirst(INPUT_NAMES[key]);

export const FORM = {
  choose: "Choose",
  notANumber: "Please type a number.",
  notSet: "not set",
  updating: "Updating",
  notUpdated: "Not updated",
  predicted: "Predicted value",
  predictedHypothetical: "Predicted, hypothetical stats",
  hypothetical: "Hypothetical",
  workingOut: "Working out the value.",
  noPrediction: "No prediction yet.",
  reset: "Reset",
  clear: "Clear",
};

/** Name what is missing: four names at most, otherwise three and how many more. */
export function stillNeeded(keys) {
  if (keys.length === ALL_INPUTS.length) return `Set all ${ALL_INPUTS.length} stats to get a prediction.`;
  return `Still needed: ${shortList(keys)}.`;
}

/** Name up to four inputs. If there are more, name three and count the rest. */
function shortList(keys) {
  const names = keys.map(inputName);
  return joinWords(names.length > 4 ? [...names.slice(0, 3), `${names.length - 3} more`] : names);
}

/** Say what differs from the real stats. Each change is { key, now, real }. */
export function changes(changed) {
  const [{ key, now, real }] = changed;
  if (changed.length === 1) return `${INPUT_NAMES[key]}: ${now}, really ${real}`;
  return `${changed.length} changes: ${shortList(changed.map((change) => change.key))}`;
}

export const missingCount = (count) => `${count} ${count === 1 ? "stat is" : "stats are"} still missing.`;
/** A message about an input that is not on the page has to say which one it means. */
export const aboutInput = (key, text) => (text.toLowerCase().includes(inputName(key)) ? text : `${INPUT_NAMES[key]}: ${text}`);

/** What stands on the button of a group: a wrong number, how many are missing, or how many were changed. */
export const groupClash = (key) => `Fix the ${inputName(key)}`;
export const groupSet = (set, all) => `${set} of ${all} set`;
export const groupChanged = (count) => `${count} changed`;
export const fixFirst = (key) => `Fix the ${inputName(key)} first.`;
export const typicalRange = (position) => `Half of all ${position ? POSITIONS[position].many : "players"} are in this range`;

// Why a number moved to the nearest possible one
export const LIMITS = {
  lowest: (value) => `The lowest possible is ${value}.`,
  highest: (value) => `The highest possible is ${value}.`,
  tenMatches: "900 minutes need at least 10 matches.",
  matchesBelowStarts: (starts) => `Matches can't be lower than starts (${starts}).`,
  matchesForMinutes: (minutes, matches) => `${minutes} minutes need at least ${matches} matches.`,
  startsAboveMatches: (matches) => `Starts can't be higher than matches (${matches}).`,
  minutesForMatches: (matches, minutes) => `${matches} matches allow at most ${minutes} minutes.`,
  minutesInLeague: "This league has 34 matches, so minutes can't be higher than 3,060.",
  shotsBelowGoals: (goals) => `Shots can't be lower than goals (${goals}).`,
  shotsBelowOnTarget: (onTarget) => `Shots can't be lower than shots on target (${onTarget}).`,
  goalsAboveShots: (shots) => `Goals can't be higher than shots (${shots}).`,
  goalsAboveOnTarget: (onTarget) => `Goals can't be higher than shots on target (${onTarget}).`,
  onTargetBelowGoals: (goals) => `Shots on target can't be lower than goals (${goals}).`,
  onTargetAboveShots: (shots) => `Shots on target can't be higher than shots (${shots}).`,
};

// Finding a player
export const SEARCH = {
  label: "Find a player, optional",
  placeholder: "Find a player",
  loading: "Loading players",
  list: "Players",
  optional: "Optional. A player fills in all the stats, or you can set them yourself.",
  listMissing: "The player list is missing. Set the stats yourself.",
  replaces: "Picking a player replaces the stats you have set.",
  notInList: "Not in our list, but you can still predict.",
  notChosen: "Pick a player from the list, or keep going without one.",
};
export const playersFound = (count) => `${count} ${count === 1 ? "player" : "players"} found`;
export const firstPlayers = (count, shown) =>
  `${count.toLocaleString("en-GB")} players found. These are the first ${shown}.`;
export const loadingPlayer = (player) => `Loading ${player}'s stats`;
export const unknownPlayer = (name) => ({
  title: `${name} is not in our list.`,
  text: `${NOT_FOUND} You can still predict without a player.`,
});
export const playerLine = (clubs, position, age) =>
  `${clubs.join(" and ")}, ${POSITIONS[position].one}, ${age} years old. Stats from ${PERIOD}.`;
export const playerDetails = (clubs, position, birthYear) =>
  `${clubs.join(" and ")}, ${POSITIONS[position].one}, born ${birthYear}`;

// Value slide
export const VERDICT = {
  undervalued: "Undervalued",
  fairly_valued: "Fairly valued",
  overvalued: "Overvalued",
  hypothetical: "Hypothetical stats",
  hypotheticalText: "Made-up stats get no label.",
  resetToReal: "Reset to real stats",
  none: "No label",
  noName: "Pick a player to compare with a real market value.",
  notChosen: "Pick a player from the list to get a label.",
  unknownName: (name) => `${name} is not in our list. ${NOT_FOUND}`,
  noRecordedValue: (player) => `We have no market value for ${player} from summer 2026.`,
  lessCertain: "This prediction is less certain",
  notATip: "Not a buying tip",
  notATipText:
    "The label compares the Transfermarkt value with the prediction, which rests mostly on earlier market values. " +
    "Expensive players are called overvalued more often, and cheap ones undervalued.",
  /** "gap" is null when it is too small to show. "direction" is above 0 when the recorded value is the higher one. */
  recorded: (value, day, gap, direction) =>
    `Transfermarkt said ${value} on ${day}, ` +
    (gap ? `${gap} ${direction > 0 ? "more" : "less"} than predicted.` : "almost exactly as predicted."),
};

/** The new prediction for screen readers. "result" is the label, or "No label" or "Hypothetical stats". */
export const spokenResult = (amount, result) => `Predicted value ${amount}. ${result}.`;

export const YEAR_CHART = {
  title: "Value over the year",
  points: ["Last year", "Mid-season", "June 2026"],
  predicted: "Predicted",
  recorded: "Transfermarkt",
  recordedOn: (day) => `Transfermarkt, ${day}`,
  usualRange: "Usual range",
  showNumbers: "Show the numbers",
  owner: (player) => (player ? `${player}, predicted value` : "Predicted value"),
  asExpected: "The model expects about the same as in mid-season.",
  expects: (gap, direction) => `The model expects ${gap} ${direction > 0 ? "more" : "less"} than in mid-season.`,
  fromTo: (low, high) => `${low} to ${high}`,
  range: (low, high) => `Usual range, ${low} to ${high}. About two in three players fall inside.`,
};

// Similar slide
export const SIMILAR = {
  yourStats: "Your stats",
  notQuality: "Similar style, not similar quality",
  nobodySimilar: "No real player is really like this",
  showTable: "Show as table",
  howRanksWork: "How the ranks work",
  stat: "Stat",
  // These words stand between two names. The second one is for "Your stats".
  playsLike: ["plays like", "look like"],
  sameStats: ["has the same style stats as", "have the same style stats as"],
  closest: ["is closest to", "are closest to"],
  comparedWith: ["compared with", "compared with"],
  use: (player) => `Use ${player}'s stats`,
  style: (description, nearAnother) =>
    `Style group: players with ${lowerFirst(description)}.${nearAnother ? " Close to another style." : ""}`,
  alike: (most, least) => `Most alike on ${inputName(most)}, least on ${inputName(least)}.`,
  moreIsNotBetter: "More is not always better.",
  details: (clubs, league, age) => `${clubs.join(" and ")}, ${league}, age ${age}`,
  ranks: (position) =>
    `Rank from 0 to 100 among ${POSITIONS[position].many} in ${PERIOD}, with the number per 90 minutes in brackets. ` +
    "Players with the same number count as half below, half above.",
};

/** Explain one rank with an example: "77 for goals means ahead of about 77% of wingers." */
export function rankExample(key, rank, position) {
  const { many } = POSITIONS[position];
  const meaning = rank >= 99 ? `ahead of almost all ${many}` : rank <= 1 ? `behind almost all ${many}` : `ahead of about ${rank}% of ${many}`;
  return `${rank} for ${inputName(key)} means ${meaning}.`;
}

// Why slide
export const PARTS = {
  earlier_values: { name: "Earlier market values", many: true },
  team_points: { name: "Team points", many: true },
  playing_time: { name: "Playing time" },
  attacking: { name: "Attacking stats", many: true },
  age: { name: "Age" },
  league: { name: "League" },
  defending: { name: "Defending stats", many: true },
};

export const WHY = {
  model:
    "This shows how the model works, not what causes a real price. " +
    "The bars do not add up to the prediction, because the parts affect each other.",
  tableText:
    "For each bar, one part is swapped for that of a typical player in the same position, from the seasons 2017/18 to 2024/25. " +
    "League is compared with the middle of the five leagues.",
  tooSmall: (amount) => `under ${amount}`,
  nothing: "Nothing moves this prediction",
  allTypical: (position) => `Each part counts the same as that of a typical ${POSITIONS[position].one}.`,
  title: (part) => `${PARTS[part].name} ${PARTS[part].many ? "move" : "moves"} this prediction most`,
  /** "player" is null for stats that are nobody's. "effect" is above 0 when the part adds value. */
  summary(player, part, effect, amount, position) {
    const { many } = PARTS[part];
    const does = effect > 0 ? (many ? "they add" : "it adds") : many ? "they take off" : "it takes off";
    const typical = part === "league" ? "the middle of the five leagues" : `a typical ${POSITIONS[position].one}`;
    return `For ${player ?? "these stats"}, ${does} ${amount} compared with ${typical}.`;
  },
};
