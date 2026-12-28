import { memo, useMemo } from "react";
import { HOME } from "../text.js";
import { placeOnPitch } from "../players.js";

/**
 * All players as dots, each in the area of their position. "found" are the players to light up,
 * or null when nobody is searching. The name of the "active" player stands next to their dot.
 */
export default function Pitch({ players, found, active }) {
  const places = useMemo(() => {
    const list = placeOnPitch(players);
    return new Map(players.map((player, index) => [player.id, list[index]]));
  }, [players]);
  const spot = active && places.get(active.id);

  return (
    <figure className={found ? "pitch searching" : "pitch"}>
      <div>
        <svg className="wide" viewBox="-1 -1 107 70" aria-hidden="true">
          <g id="pitch-drawing">
            <Lines />
            <Everyone places={places} />
            <g className="pitch-found">
              {found?.map(({ id }) => <circle key={id} cx={places.get(id).x} cy={places.get(id).y} r="1" />)}
              {spot && <circle cx={spot.x} cy={spot.y} r="1.5" />}
            </g>
          </g>
        </svg>
        {/* On a phone the same drawing is turned, so that the attack goes up. */}
        <svg className="tall" viewBox="-1 -1 70 107" aria-hidden="true">
          <use href="#pitch-drawing" transform="matrix(0 -1 1 0 0 105)" />
        </svg>
        {spot && <span className="pitch-name" aria-hidden="true" style={nameStyle(spot)}>{active.name}</span>}
      </div>
      <figcaption>{players.length > 0 && HOME.caption(players.length)}</figcaption>
    </figure>
  );
}

/** Where the name goes, in percent of the drawing, for the wide pitch and for the turned one. */
const nameStyle = ({ x, y }) => ({
  "--wide-x": `${((x + 1) / 107) * 100}%`,
  "--wide-y": `${((y + 1) / 70) * 100}%`,
  "--tall-x": `${((y + 1) / 70) * 100}%`,
  "--tall-y": `${((106 - x) / 107) * 100}%`,
});

// Drawn once, not again for every letter that is typed
const Everyone = memo(function Everyone({ places }) {
  return (
    <g className="pitch-everyone">
      {[...places].map(([id, { x, y }]) => <circle key={id} cx={x.toFixed(1)} cy={y.toFixed(1)} r="0.56" />)}
    </g>
  );
});

const Lines = () => (
  <path
    className="pitch-lines"
    d="M0 0H105V68H0ZM52.5 0V68M0 13.8H16.5V54.2H0M105 13.8H88.5V54.2H105M0 24.8H5.5V43.2H0M105 24.8H99.5V43.2H105M43.35 34a9.15 9.15 0 1 0 18.3 0a9.15 9.15 0 1 0-18.3 0"
  />
);
