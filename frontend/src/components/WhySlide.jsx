import { euros, writeEffect } from "../format.js";
import { PARTS, WHY } from "../text.js";
import DataTable from "./DataTable.jsx";

/** The seven parts that move the prediction, the strongest first. "player" is null for stats that are nobody's. */
export default function WhySlide({ answer, current, player, position }) {
  const parts = answer.drivers.toSorted((a, b) => Math.abs(b.effect_eur) - Math.abs(a.effect_eur));
  const [{ key: strongest, effect_eur: effect }] = parts;
  const inMillions = Math.abs(effect) >= 999_500;

  // The middle line stands so that the longest bar on each side fits. Every bar starts there.
  const effects = parts.map((part) => part.effect_eur);
  const highest = Math.max(0, ...effects);
  const lowest = Math.min(0, ...effects);
  const all = highest - lowest || 1;
  const share = (amount) => `${(amount / all) * 100}%`;

  return (
    <div className={current ? "why" : "why old"}>
      <h1>{effect === 0 ? WHY.nothing : WHY.title(strongest)}</h1>
      <p className="sum">
        {effect === 0 ? WHY.allTypical(position) : WHY.summary(player, strongest, effect, euros(Math.abs(effect)), position)}
      </p>
      <div className="parts" aria-hidden="true">
        {parts.map(({ key, effect_eur: amount }) => (
          <div key={key}>
            <span>{PARTS[key].name}</span>
            <div style={{ "--zero": share(-lowest) }}>
              {amount > 0 && <i className="up" style={{ insetInlineStart: share(-lowest), inlineSize: share(amount) }} />}
              {amount < 0 && <i className="down" style={{ insetInlineEnd: share(highest), inlineSize: share(-amount) }} />}
            </div>
            <b>{writeEffect(amount, inMillions)}</b>
          </div>
        ))}
      </div>
      <p className="model">{WHY.model}</p>
      <DataTable
        id="why"
        about={WHY.tableText}
        rows={parts.map(({ key, effect_eur: amount }) => [PARTS[key].name, writeEffect(amount, inMillions)])}
      />
    </div>
  );
}
