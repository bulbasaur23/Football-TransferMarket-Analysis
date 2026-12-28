import { useLayoutEffect, useRef, useState } from "react";
import { date, euros } from "../format.js";
import { YEAR_CHART } from "../text.js";
import { drawYear } from "../yearChart.js";
import DataTable from "./DataTable.jsx";

/**
 * Last year's value, the mid-season value and the prediction with its usual range.
 * "recorded" is { eur, date } and stands here only for a player with a label, otherwise it is null.
 * "children" stand below the drawing, next to the table.
 */
export default function YearChart({ lastYear, midSeason, predicted, low, high, recorded, decimals, old, children }) {
  const [box, room] = useRoom();
  const amounts = { lastYear, midSeason, predicted, low, high, recorded: recorded?.eur ?? null, decimals };
  const chart = drawYear(amounts, room.width, room.height);
  const write = (amount) => euros(amount, decimals);

  const gap = predicted - midSeason;
  const same = Math.abs(gap) < 50_000 && Math.abs(gap) < predicted * 0.02;

  return (
    <div className={old ? "year old" : "year"}>
      <div className="chart-title">
        <h2>{YEAR_CHART.title}</h2>
        <p className="sum">{same ? YEAR_CHART.asExpected : YEAR_CHART.expects(write(Math.abs(gap)), gap)}</p>
      </div>
      <div className="drawing" ref={box}><Drawing chart={chart} /></div>
      <div className="extras">
        <p className="range">{YEAR_CHART.range(write(low), write(high))}</p>
        <DataTable
          id="value"
          title={YEAR_CHART.showNumbers}
          rows={[
            [YEAR_CHART.points[0], euros(lastYear, 3)],
            [YEAR_CHART.points[1], euros(midSeason, 3)],
            [YEAR_CHART.predicted, write(predicted)],
            ...(recorded ? [[YEAR_CHART.recordedOn(date(recorded.date)), write(recorded.eur)]] : []),
            [YEAR_CHART.usualRange, YEAR_CHART.fromTo(write(low), write(high))],
          ]}
        />
        {children}
      </div>
    </div>
  );
}

const asPoints = (places) => places.map(({ x, y }) => `${x},${y}`).join(" ");

function Drawing({ chart }) {
  const { area, range, mark, points, zero } = chart;
  const [first, last] = [area[0], area.at(-1)];
  return (
    <svg className="year-chart" viewBox={`0 0 ${chart.width} ${chart.height}`} aria-hidden="true">
      <polygon className="area" points={asPoints([...area, { x: last.x, y: zero }, { x: first.x, y: zero }])} />
      <Scale chart={chart} />
      <polygon className="range-fan" points={asPoints([range.from, { x: range.x, y: range.high }, { x: range.x, y: range.low }])} />
      <line className="range-end" x1={range.x} x2={range.x} y1={range.high} y2={range.low} />
      <polyline className="known" points={asPoints(points)} />
      <line className="expected" x1={range.from.x} y1={range.from.y} x2={mark.x} y2={mark.y} />
      <circle className="predicted-mark" cx={mark.x} cy={mark.y} r="11" />
      {/* The recorded value is smaller and comes later, so both can be seen if they are almost the same. */}
      {points.map(({ x, y, label }) => (
        <g key={x}>
          <circle className="point" cx={x} cy={y} r="8" />
          {label && <text x={label.x} y={label.y} fontSize={label.size} textAnchor="middle" className="amount-at">{label.text}</text>}
        </g>
      ))}
      {chart.labels.map(({ x, y, text, size, kind }) => (
        <text key={`${kind}${y}`} x={x} y={y} fontSize={size} className={kind}>{text}</text>
      ))}
    </svg>
  );
}

/** The lines with their amounts, and the three points in time below. */
function Scale({ chart }) {
  const below = chart.zero + chart.nameSize + 9;
  return (
    <>
      {chart.ticks.map(({ y, text }) => (
        <g key={y}>
          <line className="grid" x1="0" x2={chart.lineEnd} y1={y} y2={y} />
          <text className="name" x="0" y={y - 6} fontSize={chart.nameSize}>{text}</text>
        </g>
      ))}
      {chart.times.map(({ x, text }) => (
        <text key={text} className="name" x={x} y={below} fontSize={chart.nameSize} textAnchor="middle">
          {chart.timesInTwoLines
            ? text.split(/(?<=-)| /).map((word, line) => <tspan key={word} x={x} y={below + (chart.nameSize + 3) * line}>{word}</tspan>)
            : text}
        </text>
      ))}
    </>
  );
}

/** How much room the drawing has, measured in units that grow with the visitor's text size. CSS decides its size. */
function useRoom() {
  const box = useRef(null);
  const [room, setRoom] = useState({ width: 580, height: 320 });

  useLayoutEffect(() => {
    const measure = () => {
      const { clientWidth, clientHeight } = box.current;
      if (!clientWidth || !clientHeight) return;
      const unit = (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) / 16;
      const [width, height] = [Math.round(clientWidth / unit), Math.round(clientHeight / unit)];
      setRoom((before) => (before.width === width && before.height === height ? before : { width, height }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  return [box, room];
}
