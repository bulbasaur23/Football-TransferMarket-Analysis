// Where everything goes in the chart "Value over the year". It only calculates: YearChart.jsx draws the result.
import { euros } from "./format.js";
import { YEAR_CHART } from "./text.js";

export const HEIGHT = 340;
const NARROWEST = 284; // with less room, the drawing gets smaller instead
const TOP = 30;
const ZERO = 286; // the height of €0. Heights count from the top.
const STEPS = [1e4, 1e5, 1e6, 1e7, 1e8].flatMap((size) => [size, 2 * size, 5 * size]);

/** "recorded" is null unless there is a label. Then nothing here may depend on it. */
export function drawYear({ lastYear, midSeason, predicted, low, high, recorded, decimals }, room) {
  const width = Math.max(room, NARROWEST);
  const narrow = width < 440;
  const size = narrow ? 17 : 20; // of the letters

  // The scale starts at €0 and has four steps at most
  const highest = Math.max(lastYear, midSeason, high, recorded ?? 0) * 1.06;
  const step = STEPS.find((each) => highest / each <= 4) ?? highest / 4;
  const y = (amount) => ZERO - (amount / highest) * (ZERO - TOP);
  const ticks = [];
  for (let amount = 0; amount < highest; amount += step) ticks.push({ y: y(amount), text: euros(amount) });

  // From left to right: the scale, three points in time, and the words for the last one
  const side = { predicted: euros(predicted, decimals), recorded: recorded === null ? "" : euros(recorded, decimals) };
  const sideWidth = Math.max(textWidth(YEAR_CHART.predicted, 17, true), textWidth(side.predicted, size + 2), textWidth(side.recorded, size + 2));
  const scaleEnd = narrow ? 56 : 58;
  const half = narrow ? 16 : 22; // of the box for the usual range
  const first = narrow ? 80 : 100;
  const wordsStart = width - sideWidth;
  const last = wordsStart - (narrow ? 26 : 58);
  const middle = (first + last) / 2;
  const aside = narrow ? 20 : 0; // moves the outer words below the chart away from the middle one

  const range = { x: last - half, y: y(high), width: 2 * half, height: Math.max(4, y(low) - y(high)) };
  const mark = { x1: last - half - 6, x2: last + half + (narrow ? 2 : 6), y: y(predicted) };
  const points = [{ x: first, y: y(lastYear) }, { x: middle, y: y(midSeason) }];
  if (recorded !== null) points.push({ x: last, y: y(recorded) });

  const labels = sideLabels(mark.y, recorded === null ? null : y(recorded), side, wordsStart, size);

  // The amounts next to the first two points go where nothing else is in the way
  const lines = [[points[0], points[1]], [points[1], { x: range.x, y: mark.y }]];
  if (points[2]) lines.push([points[1], points[2]]);
  const taken = [
    ...ticks.map((tick) => ({ left: 0, right: scaleEnd, top: tick.y - 9, bottom: tick.y + 9 })),
    { left: mark.x1, right: mark.x2, top: range.y, bottom: range.y + range.height },
    ...labels.map(boxOf),
  ];
  [lastYear, midSeason].forEach((amount, index) => {
    points[index].label = findSpace(points[index], euros(amount, 3), size, lines, taken);
    taken.push(boxOf(points[index].label));
  });

  return {
    width, ticks, scaleEnd, lineEnd: last + (narrow ? 18 : 48), zero: ZERO, range, mark, points, labels,
    times: YEAR_CHART.points.map((text, index) => ({ x: [first - aside, middle, last + aside][index], text })),
    timesInTwoLines: last - first < 230,
  };
}

/** "Predicted" and "Recorded" stand next to their marks, but never on top of each other. */
function sideLabels(predictedAt, recordedAt, side, x, size) {
  const heights = [predictedAt];
  if (recordedAt !== null) {
    const apart = Math.max(28, Math.abs(predictedAt - recordedAt) / 2);
    const middle = (predictedAt + recordedAt) / 2;
    heights.splice(0, 1, ...(predictedAt < recordedAt ? [middle - apart, middle + apart] : [middle + apart, middle - apart]));
  }
  const move = Math.max(0, 20 - Math.min(...heights)) - Math.max(0, Math.max(...heights) - 256); // stay inside the drawing
  const names = [[YEAR_CHART.predicted, side.predicted, "predicted"], [YEAR_CHART.recorded, side.recorded, "recorded"]];
  return heights.flatMap((height, index) => {
    const [name, amount, kind] = names[index];
    const at = height + move;
    return [{ x, y: at - 3, text: name, size: 17, kind: "name" }, { x, y: at + 19, text: amount, size: size + 2, kind }];
  });
}

/** Try places around a point, the usual ones first, and take the one that covers the least. */
function findSpace(point, text, size, lines, taken) {
  const half = textWidth(text, size) / 2;
  const above = -16;
  const below = size + 14;
  const places = [
    [0, above], [0, below], [-half / 2, above], [half / 2, above], [-half / 2, below], [half / 2, below],
    [-half, above], [half, above], [-half, below], [half, below], [half + 14, size / 3], [-half - 14, size / 3],
  ];
  let best;
  for (const [right, down] of places) {
    const label = { x: point.x + right, y: point.y + down, text, size, anchor: "middle" };
    const box = boxOf(label);
    const outside = box.top < 0 || box.bottom > ZERO + 11;
    const covered = lines.filter((line) => crosses(line, box)).length + 10 * taken.filter((other) => overlap(box, other)).length + 10 * outside;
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
