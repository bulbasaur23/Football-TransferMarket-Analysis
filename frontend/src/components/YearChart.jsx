import { useLayoutEffect, useRef, useState } from "react";
import { date, euros } from "../format.js";
import { YEAR_CHART } from "../text.js";
import { drawYear, HEIGHT } from "../yearChart.js";
import DataTable from "./DataTable.jsx";

/**
 * Last year's value, the mid-season value and the prediction with its usual range.
 * "recorded" is { eur, date } and stands here only for a player with a label, otherwise it is null.
 */
export default function YearChart({ lastYear, midSeason, predicted, low, high, recorded, decimals, old }) {
  const [box, room] = useRoom();
  const chart = drawYear({ lastYear, midSeason, predicted, low, high, recorded: recorded?.eur ?? null, decimals }, room);
  const write = (amount) => euros(amount, decimals);

  const gap = predicted - midSeason;
  const same = Math.abs(gap) < 50_000 && Math.abs(gap) < predicted * 0.02;

  return (
    <div className={old ? "year old" : "year"}>
      <h2>{YEAR_CHART.title}</h2>
      <p className="sum">{same ? YEAR_CHART.asExpected : YEAR_CHART.expects(write(Math.abs(gap)), gap)}</p>
      <div ref={box}>
        <svg className="year-chart" viewBox={`0 0 ${chart.width} ${HEIGHT}`} aria-hidden="true">
          <Scale chart={chart} />
          <rect className="range-box" {...chart.range} rx="7" />
          <polyline className="known" points={chart.points.map(({ x, y }) => `${x},${y}`).join(" ")} />
          <line className="expected" x1={chart.points[1].x} y1={chart.points[1].y} x2={chart.range.x} y2={chart.mark.y} />
          {chart.points.map(({ x, y, label }) => (
            <g key={x}>
              <circle cx={x} cy={y} r="8" />
              {label && <text x={label.x} y={label.y} fontSize={label.size} textAnchor="middle" className="amount-at">{label.text}</text>}
            </g>
          ))}
          <line className="predicted-mark" x1={chart.mark.x1} x2={chart.mark.x2} y1={chart.mark.y} y2={chart.mark.y} />
          {chart.labels.map(({ x, y, text, size, kind }) => (
            <text key={`${kind}${y}`} x={x} y={y} fontSize={size} className={kind}>{text}</text>
          ))}
        </svg>
      </div>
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
    </div>
  );
}

/** The amounts on the left with their lines, and the three points in time below. */
function Scale({ chart }) {
  return (
    <>
      {chart.ticks.map(({ y, text }) => (
        <g key={y}>
          <line className="grid" x1={chart.scaleEnd + 8} x2={chart.lineEnd} y1={y} y2={y} />
          <text className="name" x={chart.scaleEnd} y={y + 5} fontSize="17" textAnchor="end">{text}</text>
        </g>
      ))}
      {chart.times.map(({ x, text }) => (
        <text key={text} className="name" x={x} y="314" fontSize="17" textAnchor="middle">
          {chart.timesInTwoLines
            ? text.split(/(?<=-)| /).map((word, line) => <tspan key={word} x={x} y={314 + 20 * line}>{word}</tspan>)
            : text}
        </text>
      ))}
    </>
  );
}

/** How much room the drawing has, measured in units that grow with the visitor's text size. */
function useRoom() {
  const box = useRef(null);
  const [room, setRoom] = useState(580);

  useLayoutEffect(() => {
    const measure = () => {
      const textSize = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      if (box.current.clientWidth) setRoom(Math.round((box.current.clientWidth * 16) / textSize));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  return [box, room];
}
