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
  const { ticks, zero } = drawYear(SAKA, 1196, 320);
  expect(ticks.map((tick) => tick.text)).toEqual(["€0", "€50m", "€100m", "€150m"]);
  expect(ticks[0].y).toBe(zero);
  expect(ticks[1].y - ticks[2].y).toBeCloseTo(ticks[2].y - ticks[3].y);
});

test("heights are in proportion to the amounts", () => {
  const { zero, points, range, mark } = drawYear(SAKA, 1196, 320);
  const perEuro = (zero - points[0].y) / 150e6;
  expect(points.map((point) => Math.round((zero - point.y) / perEuro / 1e6))).toEqual([150, 130, 110]);
  expect((zero - mark.y) / perEuro).toBeCloseTo(SAKA.predicted, 0);
  expect((zero - range.high) / perEuro).toBeCloseTo(SAKA.high, 0);
  expect((zero - range.low) / perEuro).toBeCloseTo(SAKA.low, 0);
  expect(range.from).toEqual({ x: points[1].x, y: points[1].y }); // the fan opens where the known values end
  expect([range.x, mark.x]).toEqual([points[2].x, points[2].x]);
});

test("without a recorded value nothing in the drawing depends on one", () => {
  const chart = drawYear({ ...SAKA, recorded: null }, 1196, 320);
  expect(chart.points).toHaveLength(2);
  expect(chart.labels.map((label) => label.text)).toEqual(["Predicted", "€134.3m"]);
  // The scale ends a little above the highest amount that is shown, so an empty space can't hint at another one
  expect(chart.range.high).toBeCloseTo(chart.zero - (chart.zero - chart.top) / 1.06);
  // The filled area then ends at the prediction
  expect(chart.area.at(-1)).toEqual({ x: chart.mark.x, y: chart.mark.y });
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
  const { times, timesInTwoLines, nameSize } = drawYear({ ...SAKA, predicted: 111.367e6, decimals: 3 }, 284, 320); // a wide amount
  expect(timesInTwoLines).toBe(true);
  const [year, season, june] = ["year", "season", "2026"].map((word) => textWidth(word, nameSize, true) / 2);
  expect(times[1].x - season - (times[0].x + year)).toBeGreaterThan(5);
  expect(times[2].x - june - (times[1].x + season)).toBeGreaterThan(5);
});

test("amounts stand above the line, not on the edge of the filled area", () => {
  for (const width of [324, 580, 1196]) {
    const [lastYear, midSeason] = drawYear(SAKA, width, 320).points;
    expect(lastYear.label.y).toBeLessThan(lastYear.y);
    if (width > 440) expect(midSeason.label.y).toBeLessThan(midSeason.y); // on a phone, the line is too steep there
  }
});

test.each([284, 324, 580, 1196])("the scale ends before the first point at a width of %i", (width) => {
  const { ticks, points, nameSize } = drawYear(SAKA, width, 320);
  for (const { text } of ticks) expect(textWidth(text, nameSize)).toBeLessThan(points[0].x - 8);
});

test("no text is smaller than 16", () => {
  for (const width of [284, 324, 580, 1196]) {
    const { nameSize, labels, points } = drawYear(SAKA, width, 320);
    for (const size of [nameSize, ...labels.map((label) => label.size), points[0].label.size, points[1].label.size]) {
      expect(size).toBeGreaterThanOrEqual(16);
    }
  }
});

test("no line goes through an amount, also where it is steep", () => {
  const steep = [
    { ...SAKA, lastYear: 5e5, midSeason: 1e7, predicted: 1.87e7, low: 1.5e7, high: 2.3e7, recorded: 1.2e7 },
    { ...SAKA, lastYear: 3e6, midSeason: 1.8e6, predicted: 4.6e6, low: 3.6e6, high: 5.7e6, recorded: 1.5e7 },
    { ...SAKA, lastYear: 2e5, midSeason: 5e5, predicted: 6e5, low: 4e5, high: 9e5, recorded: 8e5 },
    { ...SAKA, lastYear: 5e4, midSeason: 2.5e5, predicted: 1.2e6, low: 8e5, high: 2e6, recorded: 1.5e6 },
    { ...SAKA, lastYear: 4e6, midSeason: 5e5, predicted: 4.5e5, low: 3e5, high: 6e5, recorded: 3e5 },
  ];
  for (const amounts of steep) {
    const { points } = drawYear(amounts, 324, 320);
    for (const { label } of points.slice(0, 2)) {
      const box = boxOf(label);
      points.slice(1).forEach((to, index) => {
        const from = points[index];
        for (let part = 0; part <= 1; part += 0.01) {
          const [x, y] = [from.x + (to.x - from.x) * part, from.y + (to.y - from.y) * part];
          expect(x > box.left && x < box.right && y > box.top && y < box.bottom - 3).toBe(false);
        }
      });
    }
  }
});

test("the chart uses all the room it gets", () => {
  expect(drawYear(SAKA, 1196, 320).width).toBe(1196);
  const low = drawYear(SAKA, 1196, 300);
  const high = drawYear(SAKA, 1196, 430);
  expect(high.zero - low.zero).toBe(130);
});

test.each([284, 324, 427, 580, 897, 1196].flatMap((width) => [[width, 300], [width, 430]]))("no text covers another one at %i by %i", (width, height) => {
  const amounts = [
    SAKA, { ...SAKA, recorded: null }, { ...SAKA, recorded: 134e6 }, { ...SAKA, lastYear: 5e4, midSeason: 200e6 },
    { ...SAKA, lastYear: 200e6, midSeason: 5e4 }, { ...SAKA, lastYear: 130e6 },
    { lastYear: 9e5, midSeason: 1.2e6, predicted: 1995500, low: 1.6e6, high: 2.4e6, recorded: 2e6, decimals: 3 },
    { lastYear: 80e6, midSeason: 80e6, predicted: 78e6, low: 66e6, high: 90e6, recorded: 80e6, decimals: 1 },
    { lastYear: 5e4, midSeason: 5e4, predicted: 61000, low: 45000, high: 90000, recorded: 5e4, decimals: 1 },
  ];
  for (const each of amounts) {
    const { labels, points, width: total } = drawYear(each, width, height);
    const boxes = [...labels, ...points.flatMap((point) => point.label ?? [])].map(boxOf);
    boxes.forEach((box, index) => {
      expect(box.right).toBeLessThanOrEqual(total + 1);
      expect(box.left).toBeGreaterThanOrEqual(-1);
      expect(box.top).toBeGreaterThanOrEqual(0);
      boxes.slice(index + 1).forEach((other) => expect(overlap(box, other)).toBe(false));
    });
  }
});
