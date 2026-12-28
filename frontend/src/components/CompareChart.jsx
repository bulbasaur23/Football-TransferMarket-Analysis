import { INPUT_NAMES, rankExample, SIMILAR } from "../text.js";
import DataTable from "./DataTable.jsx";

/** Eight pairs of bars: the ranks of "mine" next to the ranks of a similar player. Both are lists of { key, value, percentile }. */
export default function CompareChart({ name, mine, player, position }) {
  const pairs = mine.map((stat) => ({ ...stat, other: player.stats.find(({ key }) => key === stat.key) }));

  const gap = ({ percentile, other }) => Math.abs(percentile - other.percentile);
  const byGap = pairs.toSorted((a, b) => gap(a) - gap(b));
  const [most, least] = [byGap[0], byGap.at(-1)];
  const example = pairs.find(({ value }) => value > 0); // nobody is behind a player with 0 goals

  return (
    <div>
      <p className="sum">
        {gap(most) < gap(least) && `${SIMILAR.alike(most.key, least.key)} `}
        {example && `${rankExample(example.key, example.percentile, position)} `}
        {SIMILAR.moreIsNotBetter}
      </p>
      <p className="key"><span>{name}</span> <span className="other">{player.name}</span></p>
      <div className="compare" aria-hidden="true">
        {pairs.map(({ key, percentile, other }) => (
          <div key={key}>
            <div className="pair">
              <Bar rank={percentile} />
              <Bar rank={other.percentile} className="other" />
            </div>
            {INPUT_NAMES[key].replace("Interceptions", "Inter\u00adcep\u00adtions") /* where the word may break */}
          </div>
        ))}
      </div>
      <DataTable
        id="similar"
        about={SIMILAR.ranks(position)}
        head={[SIMILAR.stat, name, player.name]}
        rows={pairs.map(({ key, percentile, value, other }) => [
          INPUT_NAMES[key], withNumber(percentile, value), withNumber(other.percentile, other.value),
        ])}
      />
    </div>
  );
}

const withNumber = (rank, value) => `${rank} (${value.toFixed(2)})`;

function Bar({ rank, className }) {
  return <div className={className}><b>{rank}</b><i style={{ "--rank": rank / 100 }} /></div>;
}
