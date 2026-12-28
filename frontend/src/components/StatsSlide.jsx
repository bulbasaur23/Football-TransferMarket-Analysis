import { writeValue } from "../format.js";
import { GROUPS, INPUT_NAMES, loadingPlayer, PAGE, playerLine } from "../text.js";

/** The 17 inputs in three groups. "player" is the chosen player, "loading" the one whose stats are on their way. */
export default function StatsSlide({ status, options, inputs, player, loading, count }) {
  const waiting = status === "loading" || loading;
  const about = loading ? loadingPlayer(loading.name) : player && playerLine(player.clubs, inputs.position, inputs.age);
  const described = Object.fromEntries((options?.inputs ?? []).map((input) => [input.key, input]));

  return (
    <>
      <div className="stats-top">
        <div>
          <h1>{(loading ?? player)?.name ?? PAGE.statsTitle}</h1>
          <p className="quiet" role="status">{about}</p>
        </div>
        <p className="live">
          {!waiting && PAGE.statsSet}
          <strong>{count}</strong>
        </p>
      </div>
      <div className={waiting ? "stats waiting" : "stats"}>
        {GROUPS.map((group) => (
          <section key={group.title}>
            <h2>{group.title}</h2>
            {group.inputs.map((key) => (
              <div className="field" key={key}>
                <span>{INPUT_NAMES[key]}</span>
                {options && !waiting && (
                  key in inputs ? <b>{writeValue(described[key], inputs[key])}</b> : <span>{PAGE.notSet}</span>
                )}
                <i className="rail" />
              </div>
            ))}
          </section>
        ))}
      </div>
    </>
  );
}
