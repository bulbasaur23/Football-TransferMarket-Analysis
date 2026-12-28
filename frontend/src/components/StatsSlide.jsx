import { GROUPS, INPUT_NAMES, PAGE } from "../text.js";

/** The 17 inputs in three groups. */
export default function StatsSlide({ status, count }) {
  return (
    <>
      <div className="stats-top">
        <h1>{PAGE.statsTitle}</h1>
        <p className="live">
          {status !== "loading" && PAGE.statsSet}
          <strong>{count}</strong>
        </p>
      </div>
      <div className={status === "loading" ? "stats waiting" : "stats"}>
        {GROUPS.map((group) => (
          <section key={group.title}>
            <h2>{group.title}</h2>
            {group.inputs.map((key) => (
              <div className="field" key={key}>
                <span>{INPUT_NAMES[key]}</span>
                {status === "ready" && <span>{PAGE.notSet}</span>}
                <i className="rail" />
              </div>
            ))}
          </section>
        ))}
      </div>
    </>
  );
}
