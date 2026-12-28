import { INPUT_NAMES, rankExample, SIMILAR } from "../text.js";
import DataTable from "./DataTable.jsx";

/**
 * Eight stats with two bars each, which grow from the name in the middle: the ranks of "mine" to the left, those of a
 * similar player to the right. Both are lists of { key, value, percentile }. "children" stand below, before the table.
 * "about" is the first text above the table.
 */
export default function CompareChart({ name, mine, player, position, about, children }) {
  const pairs = mine.map((stat) => ({ ...stat, other: player.stats.find(({ key }) => key === stat.key) }));

  const gap = ({ percentile, other }) => Math.abs(percentile - other.percentile);
  const byGap = pairs.toSorted((a, b) => gap(a) - gap(b));
  const [most, least] = [byGap[0], byGap.at(-1)];
  const example = pairs.find(({ value }) => value > 0); // nobody is behind a player with 0 goals

  return (
    <>
      <div className="compare" aria-hidden="true">
        {pairs.map(({ key, percentile, other }) => (
          <div className="pair" key={key}>
            <b>{percentile}</b>
            <i style={{ "--rank": percentile / 100 }} />
            <span>{INPUT_NAMES[key].replace("Interceptions", "Inter\u00adcep\u00adtions") /* where the word may break */}</span>
            <i className="other" style={{ "--rank": other.percentile / 100 }} />
            <b className="other">{other.percentile}</b>
          </div>
        ))}
      </div>
      <p className="sum">
        {gap(most) < gap(least) && `${SIMILAR.alike(most.key, least.key)} `}
        {example && `${rankExample(example.key, example.percentile, position)} `}
        {SIMILAR.moreIsNotBetter}
      </p>
      {children}
      <DataTable
        id="similar"
        title={SIMILAR.howRanksWork}
        about={`${SIMILAR.ranks(position)} ${about}`}
        head={[SIMILAR.stat, name, player.name]}
        rows={pairs.map(({ key, percentile, value, other }) => [
          INPUT_NAMES[key], withNumber(percentile, value), withNumber(other.percentile, other.value),
        ])}
      />
    </>
  );
}

const withNumber = (rank, value) => `${rank} (${value.toFixed(2)})`;
