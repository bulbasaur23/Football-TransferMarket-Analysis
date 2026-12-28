import { euros } from "../format.js";
import { SIMILAR } from "../text.js";
import CompareChart from "./CompareChart.jsx";

/**
 * The five real players with the most similar style. "picked" is the place of the one to compare with.
 * "leagues" turns a league's code into its name. "me" is how to call the stats on the page.
 */
export default function SimilarSlide({ answer, current, leagues, me, position, picked, onPick, onUse }) {
  const players = answer.similar_players;
  const player = players[picked];
  const nobodySimilar = answer.warnings.some((warning) => warning.code === "nobody_similar");
  const { description, near_edge: nearAnother } = answer.group;

  let title = SIMILAR.playsLike;
  if (nobodySimilar) title = picked ? SIMILAR.comparedWith : SIMILAR.closest;
  else if (player.distance < 0.005) title = SIMILAR.sameStats;

  return (
    <div className={current ? "similar" : "similar old"}>
      <h1>{title(player.name)}</h1>
      <p className="say">{SIMILAR.style(description, nearAnother)}</p>
      <div className="sides">
        <CompareChart name={me} mine={answer.style_profile.stats} player={player} position={position} />
        <div>
          <h2>{nobodySimilar ? SIMILAR.nobodySimilar : SIMILAR.notQuality}</h2>
          <div className="players">
            {players.map(({ id, name, clubs, league, age, recorded_value: recorded }, index) => (
              <button key={id} aria-pressed={index === picked} onClick={() => onPick(index)}>
                <span>
                  <b>{name}</b> <small>{SIMILAR.details(clubs, leagues[league], age)}</small>
                </span>{" "}
                <strong>{euros(recorded.eur)}</strong>
              </button>
            ))}
          </div>
          <button className="ghost" onClick={() => onUse(player)}>{SIMILAR.use(player.name)}</button>
        </div>
      </div>
    </div>
  );
}
