import { expect, test } from "vitest";
import { drawYear, textWidth } from "../yearChart.js";

const SAKA = { lastYear: 150e6, midSeason: 130e6, predicted: 134303881, low: 113449841, high: 153584171, recorded: 110e6, decimals: 1 };
const boxOf = ({ x, y, text, size, anchor, kind }) => {
  const width = textWidth(text, size, kind === "name");
  const left = anchor === "middle" ? x - width / 2 : anchor === "end" ? x - width : x;
  return { left, right: left + width, top: y - size * 0.8, bottom: y + 3 };
};
const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

test("the scale starts at 0 and has a few round steps", () => {
  const { ticks, zero } = drawYear(SAKA, 580);
  expect(ticks.map((tick) => tick.text)).toEqual(["€0", "€50m", "€100m", "€150m"]);
  expect(ticks[0].y).toBe(zero);
  expect(ticks[1].y - ticks[2].y).toBeCloseTo(ticks[2].y - ticks[3].y);
});

test("heights are in proportion to the amounts", () => {
  const { zero, points, range, mark } = drawYear(SAKA, 580);
  const perEuro = (zero - points[0].y) / 150e6;
  expect(points.map((point) => Math.round((zero - point.y) / perEuro / 1e6))).toEqual([150, 130, 110]);
  expect((zero - mark.y) / perEuro).toBeCloseTo(SAKA.predicted, 0);
  expect((zero - range.y) / perEuro).toBeCloseTo(SAKA.high, 0);
  expect((zero - range.y - range.height) / perEuro).toBeCloseTo(SAKA.low, 0);
});

test("without a recorded value nothing in the drawing depends on one", () => {
  const chart = drawYear({ ...SAKA, recorded: null }, 580);
  expect(chart.points).toHaveLength(2);
  expect(chart.labels.map((label) => label.text)).toEqual(["Predicted", "€134.3m"]);
  // The scale ends a little above the highest amount that is shown, so an empty space can't hint at another one
  expect(chart.range.y).toBeCloseTo(chart.zero - (chart.zero - 30) / 1.06);
});

test("no text is wider than expected", () => {
  // Measured in a browser, with letters of size 100
  for (const [text, width] of [["€80m", 296], ["€134.304m", 575], ["€444.444m", 596]]) {
    expect(textWidth(text, 100)).toBeGreaterThanOrEqual(width);
    expect(textWidth(text, 100)).toBeLessThan(width * 1.1);
  }
  expect(textWidth("Predicted", 100, true)).toBeGreaterThanOrEqual(456);
});

test("the words below the points don't touch on the narrowest screen", () => {
  const { times, timesInTwoLines } = drawYear({ ...SAKA, predicted: 111.367e6, decimals: 3 }, 284); // a wide amount
  expect(timesInTwoLines).toBe(true);
  const [year, season, june] = ["year", "season", "2026"].map((word) => textWidth(word, 17, true) / 2);
  expect(times[1].x - season - (times[0].x + year)).toBeGreaterThan(5);
  expect(times[2].x - june - (times[1].x + season)).toBeGreaterThan(5);
});

test.each([284, 324, 427, 580])("no text covers another one at a width of %i", (width) => {
  const amounts = [
    SAKA, { ...SAKA, recorded: null }, { ...SAKA, recorded: 134e6 }, { ...SAKA, lastYear: 5e4, midSeason: 200e6 },
    { ...SAKA, lastYear: 200e6, midSeason: 5e4 }, { ...SAKA, lastYear: 130e6 },
    { lastYear: 9e5, midSeason: 1.2e6, predicted: 1995500, low: 1.6e6, high: 2.4e6, recorded: 2e6, decimals: 3 },
    { lastYear: 80e6, midSeason: 80e6, predicted: 78e6, low: 66e6, high: 90e6, recorded: 80e6, decimals: 1 },
    { lastYear: 5e4, midSeason: 5e4, predicted: 61000, low: 45000, high: 90000, recorded: 5e4, decimals: 1 },
  ];
  for (const each of amounts) {
    const { labels, points, width: total } = drawYear(each, width);
    const boxes = [...labels, ...points.flatMap((point) => point.label ?? [])].map(boxOf);
    boxes.forEach((box, index) => {
      expect(box.right).toBeLessThanOrEqual(total + 1);
      expect(box.top).toBeGreaterThanOrEqual(0);
      boxes.slice(index + 1).forEach((other) => expect(overlap(box, other)).toBe(false));
    });
  }
});
