// Amounts, dates and lists as text
import { WHY } from "./text.js";

/** Write an amount in a short way: €134.3m or €933k. */
export function euros(amount, decimals = 1) {
  const thousands = round(amount / 1e3, Math.max(0, decimals - 1));
  if (thousands === 0) return "€0";
  return thousands < 1000 ? `€${thousands}k` : `€${round(amount / 1e6, decimals)}m`;
}

/** Return how many decimals are needed so that different amounts don't look equal, three at most. */
export function enoughDecimals(amounts) {
  const different = (texts) => new Set(texts).size;
  return [1, 2].find((decimals) => different(amounts.map((x) => euros(x, decimals))) === different(amounts)) ?? 3;
}

/** Write an amount in words, for screen readers. */
export function spokenEuros(amount, decimals = 1) {
  const thousands = Math.round(amount / 1e3);
  return thousands < 1000 ? `${thousands} thousand euros` : `${round(amount / 1e6, decimals)} million euros`;
}

/** Write what a part adds or takes off: +€5.5m or −€0.7m. All parts of a chart use the same unit. */
export function writeEffect(effect, inMillions) {
  const [size, unit, smallest] = inMillions ? [1e6, "m", 0.1] : [1e3, "k", 1];
  const amount = round(Math.abs(effect) / size, inMillions ? 1 : 0);
  if (effect === 0) return "€0";
  return amount === 0 ? WHY.tooSmall(`€${smallest}${unit}`) : `${effect > 0 ? "+" : "−"}€${amount}${unit}`;
}

/** Turn 2026-06-03 into 3 June 2026. */
export const date = (day) =>
  new Date(`${day}T12:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

/** Write one of the 17 inputs. "input" is its description from the backend. */
export function writeValue(input, value) {
  if (input.choices) return input.choices.find((choice) => choice.value === value).label;
  if (input.key.endsWith("_eur")) return euros(value, 3);
  return input.step < 1 ? value.toFixed(2) : value.toLocaleString("en-GB");
}

export const joinWords = (words) =>
  words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;

export const lowerFirst = (text) => text.charAt(0).toLowerCase() + text.slice(1);

const round = (number, decimals) => Number(number.toFixed(decimals));
