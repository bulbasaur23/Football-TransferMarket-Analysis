// How the 17 inputs behave: which numbers are possible, where they sit on a slider, and how typed text is read

import { writeValue } from "./format.js";
import { ALL_INPUTS, LIMITS } from "./text.js";

const SHORT_LEAGUES = ["bundesliga", "ligue_1"]; // 34 matches a season instead of 38
const isMoney = (input) => input.key.endsWith("_eur");

/** Turn the backend's list of inputs into { goals_per_90: {...}, age: {...}, ... }. */
export function describeInputs(list) {
  const options = Object.fromEntries(list.map((input) => [input.key, input]));
  options.matches = { ...options.matches, min: Math.ceil(options.minutes.min / 90) }; // 900 minutes need ten matches
  return options;
}

/** Return the lowest and highest number that fits the other inputs, each with the reason for it. */
function limits(key, options, inputs) {
  const { min, max } = options[key];
  const write = (value) => writeValue(options[key], value);
  let low = { value: min, reason: key === "matches" ? LIMITS.tenMatches : LIMITS.lowest(write(min)) };
  let high = { value: max, reason: LIMITS.highest(write(max)) };

  // An input that is not set yet limits nothing: a comparison with undefined is always false.
  const atLeast = (value, reason) => { if (value > low.value) low = { value, reason }; };
  const atMost = (value, reason) => { if (value < high.value) high = { value, reason }; };

  const { matches, starts, minutes, league } = inputs;
  const { goals_per_90: goals, shots_per_90: shots, shots_on_target_per_90: onTarget } = inputs;

  if (key === "matches") {
    const needed = Math.ceil(minutes / 90);
    atLeast(starts, LIMITS.matchesBelowStarts(starts));
    atLeast(needed, LIMITS.matchesForMinutes(minutes?.toLocaleString("en-GB"), needed));
  }
  if (key === "starts") atMost(matches, LIMITS.startsAboveMatches(matches));
  if (key === "minutes") {
    atMost(90 * matches, LIMITS.minutesForMatches(matches, write(90 * matches)));
    if (SHORT_LEAGUES.includes(league)) atMost(34 * 90, LIMITS.minutesInLeague);
  }
  if (key === "shots_per_90") {
    atLeast(onTarget, LIMITS.shotsBelowOnTarget(onTarget?.toFixed(2)));
    atLeast(goals, LIMITS.shotsBelowGoals(goals?.toFixed(2)));
  }
  if (key === "shots_on_target_per_90") {
    atLeast(goals, LIMITS.onTargetBelowGoals(goals?.toFixed(2)));
    atMost(shots, LIMITS.onTargetAboveShots(shots?.toFixed(2)));
  }
  if (key === "goals_per_90") {
    atMost(onTarget, LIMITS.goalsAboveOnTarget(onTarget?.toFixed(2)));
    atMost(shots, LIMITS.goalsAboveShots(shots?.toFixed(2)));
  }
  return { low, high };
}

/** Return the possible value nearest to the wanted one. "reason" is empty when nothing had to move. */
export function nearestPossible(key, wanted, options, inputs) {
  const input = options[key];
  if (input.choices) return { value: wanted, reason: "" };
  const step = isMoney(input) ? 1000 : 1; // amounts are shown in thousands, so they are stored that way too
  const value = input.step < 1 ? Number(wanted.toFixed(2)) : Math.round(wanted / step) * step + 0; // + 0 turns "-0" into 0
  const { low, high } = limits(key, options, inputs);
  if (value < low.value) return low;
  if (value > high.value) return high;
  return { value, reason: "" };
}

/** Return the first number that doesn't fit the others as { key, text }, or null. Only a new league can cause this. */
export function firstClash(options, inputs) {
  for (const key of ALL_INPUTS) {
    if (!(key in inputs)) continue;
    const { value, reason } = nearestPossible(key, inputs[key], options, inputs);
    if (value !== inputs[key]) return { key, text: reason };
  }
  return null;
}

/** Where a number sits on its slider, from 0 to 1. Small market values get more room than large ones. */
export function toPosition(input, value) {
  const share = Math.min(1, Math.max(0, (value - input.min) / (input.max - input.min)));
  return isMoney(input) ? Math.cbrt(share) : share;
}

/** The number at a place on the slider. Market values are rounded to amounts that are easy to read. */
export function fromPosition(input, position) {
  const share = isMoney(input) ? position ** 3 : position;
  const value = input.min + share * (input.max - input.min);
  return isMoney(input) ? Math.round(value / stepAt(input, value)) * stepAt(input, value) : value;
}

function stepAt(input, value) {
  if (!isMoney(input)) return input.step;
  if (value < 1e6) return 25e3;
  if (value < 1e7) return 1e5;
  return value < 5e7 ? 5e5 : 1e6;
}

const KEY_STEPS = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 };

/** The number that a key on the slider asks for, or null when the key does nothing there. */
export function keyTarget(input, value, key) {
  if (key === "Home") return input.min;
  if (key === "End") return input.max;
  if (!(key in KEY_STEPS)) return null;
  return value === undefined ? input.min : value + KEY_STEPS[key] * stepAt(input, value);
}

/** Read typed text. Returns undefined for an empty box and NaN when it isn't a number. */
export function readNumber(input, text) {
  if (!text.trim()) return undefined;
  const written = text.toLowerCase().replace(/[\s€]/g, "").replace("−", "-");
  if (isMoney(input)) return readAmount(written);
  // Matches, minutes and age have no decimals, so "2,210" and "2.210" are both 2210.
  return readPlain(input.step < 1 ? written : written.replace(/^(-?\d)[.,](?=\d{3}$)/, "$1"));
}

/** "€725,000", "725k" and "0.725m" are the same amount. A small number without a letter means millions. */
function readAmount(written) {
  const [, number, letter] = written.match(/^(.*?)(k|m|million)?$/);
  const inMillions = letter?.startsWith("m");
  // In "725,000" the comma splits thousands. In "2,5" and "1,234m" it is a decimal point.
  if (!inMillions && /^-?[1-9]\d{0,2}(,\d{3})+$/.test(number)) {
    return Number(number.replaceAll(",", "")) * (letter ? 1e3 : 1);
  }
  const value = readPlain(number);
  if (letter === "k") return value * 1e3;
  return inMillions || Math.abs(value) < 1e4 ? value * 1e6 : value;
}

function readPlain(written) {
  const plain = written.replace(",", ".");
  return /^-?(\d+\.?\d*|\.\d+)$/.test(plain) ? Number(plain) : NaN;
}
