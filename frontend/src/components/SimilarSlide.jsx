import { euros } from "../format.js";
import { SIMILAR } from "../text.js";
import CompareChart from "./CompareChart.jsx";

/**
 * The stats on the page head to head with one of the five real players with the most similar style.
 * "picked" is the place of that one. "leagues" turns a league's code into its name.
 * "player" is null if the stats on the page are nobody's, and "inputs" are these stats.
 */
export default function SimilarSlide({ answer, current, leagues, player, inputs, picked, onPick, onUse }) {
  const players = answer.similar_players;
  const other = players[picked];
  const nobodySimilar = answer.warnings.some((warning) => warning.code === "nobody_similar");
  const { description, near_edge: nearAnother } = answer.group;
  const me = player?.name ?? SIMILAR.yourStats;

  let between = SIMILAR.playsLike;
  if (nobodySimilar) between = picked ? SIMILAR.comparedWith : SIMILAR.closest;
  else if (other.distance < 0.005) between = SIMILAR.sameStats;

  return (
    <div className={current ? "similar" : "similar old"}>
      <h1>
        <span style={{ "--letters": me.length }}>{me}</span>{" "}
        <small>{between[player ? 0 : 1]}</small>{" "}
        <span style={{ "--letters": other.name.length }}>{other.name}</span>
      </h1>
      <div className="details">
        <p>{player && SIMILAR.details(player.clubs, leagues[inputs.league], inputs.age)}</p>
        <p>{SIMILAR.details(other.clubs, leagues[other.league], other.age)}</p>
      </div>
      <CompareChart
        name={me}
        mine={answer.style_profile.stats}
        player={other}
        position={inputs.position}
        about={SIMILAR.style(description, nearAnother)}
      >
        <h2>{nobodySimilar ? SIMILAR.nobodySimilar : SIMILAR.notQuality}</h2>
        <div className="players">
          {players.map(({ id, name, recorded_value: recorded }, index) => (
            <button key={id} aria-pressed={index === picked} onClick={() => onPick(index)}>
              <b>{name}</b> <span>{euros(recorded.eur)}</span>
            </button>
          ))}
        </div>
        <button className="ghost" onClick={() => onUse(other)}>{SIMILAR.use(other.name)}</button>
      </CompareChart>
    </div>
  );
}
