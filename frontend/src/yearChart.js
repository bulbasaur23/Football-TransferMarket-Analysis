// Where everything goes in the chart "Value over the year". It only calculates: YearChart.jsx draws the result.
import { euros } from "./format.js";
import { YEAR_CHART } from "./text.js";

const NARROWEST = 284; // with less room, the drawing gets smaller instead
const TOP = 34;
const STEPS = [1e4, 1e5, 1e6, 1e7, 1e8].flatMap((size) => [size, 2 * size, 5 * size]);

// Sizes of the letters: "name" for words, "amount" for the first two points, "side" for the amounts on the right.
// "left" is where the first point stands, "gap" is the room between the last one and its words.
const NARROW = { name: 16, amount: 18, side: 18, left: 68, gap: 18 };
const MIDDLE = { name: 17, amount: 21, side: 24, left: 84, gap: 24 };
const WIDE = { name: 18, amount: 27, side: 32, left: 96, gap: 28 };

/** "recorded" is null unless there is a label. Then nothing here may depend on it. */
export function drawYear({ lastYear, midSeason, predicted, low, high, recorded, decimals }, room, height) {
  const width = Math.max(room, NARROWEST);
  const size = width < 440 ? NARROW : width < 760 ? MIDDLE : WIDE;

  // From left to right: three points in time, and the words for the last one
  const side = { predicted: euros(predicted, decimals), recorded: recorded === null ? "" : euros(recorded, decimals) };
  const names = recorded === null ? [YEAR_CHART.predicted] : [YEAR_CHART.predicted, YEAR_CHART.recorded];
  const sideWidth = Math.max(
    ...names.map((name) => textWidth(name, size.name, true)),
    ...Object.values(side).map((amount) => textWidth(amount, size.side)),
  );
  const wordsStart = width - sideWidth;
  const first = size.left;
  const last = wordsStart - size.gap;
  const middle = (first + last) / 2;
  const aside = size === NARROW ? 8 : 0; // moves the outer words below the chart away from the middle one
  const timesInTwoLines = last - first < 230;
  const zero = height - (timesInTwoLines ? 50 : 34); // the height of €0. Heights count from the top.

  // The scale starts at €0 and has four steps at most
  const highest = Math.max(lastYear, midSeason, high, recorded ?? 0) * 1.06;
  const step = STEPS.find((each) => highest / each <= 4) ?? highest / 4;
  const y = (amount) => zero - (amount / highest) * (zero - TOP);
  const ticks = [];
  for (let amount = 0; amount < highest; amount += step) ticks.push({ y: y(amount), text: euros(amount) });

  const points = [{ x: first, y: y(lastYear) }, { x: middle, y: y(midSeason) }];
  const start = { ...points[1] };
  const mark = { x: last, y: y(predicted) };
  if (recorded !== null) points.push({ x: last, y: y(recorded) });
  const range = { x: last, from: start, high: y(high), low: y(low) }; // it opens like a fan from the mid-season value

  // The filled area lies under the known values. Without a recorded one, it goes on to the prediction.
  const area = [...points.map(({ x, y: top }) => ({ x, y: top })), ...(recorded === null ? [mark] : [])];

  const labels = sideLabels(mark.y, recorded === null ? null : y(recorded), side, wordsStart, size, zero);

  // The amounts next to the first two points go where nothing else is in the way
  const lines = [[points[0], start], ...[mark, points[2]].filter(Boolean).map((end) => [start, end])];
  const edges = [range.high, range.low].map((end) => [start, { x: last, y: end }]); // of the fan. Text is easy to read there.
  const taken = [
    ...ticks.map((tick) => ({ left: 0, right: textWidth(tick.text, size.name), top: tick.y - size.name - 5, bottom: tick.y - 3 })),
    { left: last - 14, right: last + 14, top: range.high, bottom: range.low },
    ...labels.map(boxOf),
  ];
  [lastYear, midSeason].forEach((amount, index) => {
    points[index].label = findSpace(points[index], euros(amount, 3), size.amount, { lines, edges, taken, zero });
    taken.push(boxOf(points[index].label));
  });

  return {
    width, height, top: TOP, zero, ticks, lineEnd: last, nameSize: size.name, area, range, mark, points, labels, timesInTwoLines,
    times: YEAR_CHART.points.map((text, index) => ({ x: [first - aside, middle, last + aside][index], text })),
  };
}

/** The words for the prediction and the recorded value stand next to their marks, but never on top of each other. */
function sideLabels(predictedAt, recordedAt, amounts, x, size, zero) {
  const heights = [predictedAt];
  if (recordedAt !== null) {
    const apart = Math.max((size.name + size.side) / 2 + 8, Math.abs(predictedAt - recordedAt) / 2);
    const middle = (predictedAt + recordedAt) / 2;
    heights.splice(0, 1, ...(predictedAt < recordedAt ? [middle - apart, middle + apart] : [middle + apart, middle - apart]));
  }
  const highest = size.name + 3;
  const lowest = zero - size.side - 8;
  const move = Math.max(0, highest - Math.min(...heights)) - Math.max(0, Math.max(...heights) - lowest); // stay inside the drawing
  return heights.flatMap((height, index) => {
    const kind = ["predicted", "recorded"][index];
    const at = height + move;
    return [
      { x, y: at - 3, text: YEAR_CHART[kind], size: size.name, kind: "name" },
      { x, y: at + size.side - 3, text: amounts[kind], size: size.side, kind },
    ];
  });
}

/** Try places around a point, the nearest ones first, and take the one that covers the least. */
function findSpace(point, text, size, { lines, edges, taken, zero }) {
  const half = textWidth(text, size) / 2;
  const above = -18;
  const below = size + 14;
  const inside = Math.max(0, half - point.x); // how far the text has to move to the right to stay in the drawing
  const beside = half + 16;
  const places = [];
  for (const further of [0, size / 2, size, 1.5 * size]) {
    for (const down of [above - further, below + further]) {
      for (const right of [0, half / 2, -half / 2, half, -half, beside, -beside]) places.push([right, down]);
    }
  }
  places.splice(14, 0, [beside, size / 3], [-beside, size / 3]); // next to the point
  let best;
  for (const [right, down] of places) {
    const label = { x: point.x + Math.max(right, inside), y: Math.min(point.y + down, zero - 4), text, size, anchor: "middle" };
    const box = boxOf(label);
    const outside = box.top < 0 || box.bottom > zero;
    const crossed = (all) => all.filter((line) => crosses(line, box)).length;
    const covered = 10 * (taken.filter((other) => overlap(box, other)).length + outside) + 5 * crossed(lines) + crossed(edges);
    if (!best || covered < best.covered) best = { label, covered };
    if (covered === 0) break;
  }
  return best.label;
}

// How wide bold letters are, compared with their size. All digits count as the widest one.
const BOLD = { "€": 0.65, ".": 0.25, k: 0.6, m: 0.92 };
const DIGIT = 0.71;

/** About how wide a text is, never less than in the browser. Names are thin, amounts are bold. */
export function textWidth(text, size, isName = false) {
  if (isName) return text.length * size * 0.53;
  return [...text].reduce((sum, letter) => sum + (BOLD[letter] ?? DIGIT), 0) * size;
}

function boxOf({ x, y, text, size, anchor, kind }) {
  const width = textWidth(text, size, kind === "name");
  const left = anchor === "middle" ? x - width / 2 : x;
  return { left, right: left + width, top: y - size * 0.8, bottom: y + 3 };
}

const overlap = (a, b) => a.left < b.right + 5 && b.left < a.right + 5 && a.top < b.bottom + 1 && b.top < a.bottom + 1;

/** Does a line between two points go through the box? Fifty places on it are enough to know. */
function crosses([from, to], box) {
  return Array.from({ length: 51 }, (_, index) => index / 50).some((part) => {
    const x = from.x + (to.x - from.x) * part;
    const y = from.y + (to.y - from.y) * part;
    return x > box.left - 3 && x < box.right + 3 && y > box.top - 3 && y < box.bottom + 3;
  });
}
