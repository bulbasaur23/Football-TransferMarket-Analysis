import { date, enoughDecimals, euros } from "../format.js";
import { FORM, VERDICT, YEAR_CHART } from "../text.js";
import More from "./More.jsx";

/** The amounts that stand on the Value slide, and with how many decimals they are written. */
export function amountsOf(answer, current) {
  const { predicted_value_eur: value, fair_range_eur: { low, high }, comparison } = answer;
  const recorded = current && comparison.status === "labelled" ? comparison.recorded_value_eur : null;
  const decimals = enoughDecimals([value, low, high, ...(recorded === null ? [] : [recorded])]);
  return { decimals, value: euros(value, decimals), low: euros(low, decimals), high: euros(high, decimals) };
}

/**
 * The predicted value and what there is to say about it. "current" is false for an old answer: then there is no
 * label, and "old" says why. "owner" is a name or null, "listed" is true if a typed name is in our list.
 */
export default function ValueSlide({ answer, current, old, owner, name, listed, onReset }) {
  const { value, low, high, decimals } = amountsOf(answer, current);
  const lessCertain = answer.warnings.filter((warning) => warning.code !== "nobody_similar");
  return (
    <div className="value">
      <h1>
        {YEAR_CHART.owner(owner)} <span className={current ? "amount" : "amount old"} style={{ "--letters": value.length }}>{value}</span>
      </h1>
      {current
        ? <Verdict comparison={answer.comparison} predicted={answer.predicted_value_eur} {...{ decimals, owner, name, listed, onReset }} />
        : <NoLabel title={old.word}>{old.reason}</NoLabel>}
      {current && lessCertain.length > 0 && (
        <More id="certain" title={VERDICT.lessCertain}>{lessCertain.map((warning) => warning.message).join(" ")}</More>
      )}
      <p className={current ? "range" : "range old"}>{YEAR_CHART.range(low, high)}</p>
    </div>
  );
}

/** The label, or why there is none. */
function Verdict({ comparison, predicted, decimals, owner, name, listed, onReset }) {
  switch (comparison.status) {
    case "labelled": {
      const { label, recorded_value_eur: recorded, recorded_date: day, gap_eur: gap } = comparison;
      const tooSmall = Math.abs(gap) < Math.min(50_000, recorded * 0.005);
      return (
        <>
          <p className="tag"><LabelIcon label={label} />{VERDICT[label]}</p>
          <p className="say">
            {VERDICT.recorded(euros(recorded, decimals), date(day), tooSmall ? null : euros(Math.abs(gap), decimals), gap)}
          </p>
          <More id="tip" title={VERDICT.notATip}>{VERDICT.notATipText}</More>
        </>
      );
    }
    case "hypothetical":
      return (
        <>
          <p className="tag made-up">
            <svg viewBox="0 0 44 24" aria-hidden="true"><path d="m12 20 2-6L27 1l4 4-13 13Z" /></svg>
            {VERDICT.hypothetical}
          </p>
          <p className="say">{VERDICT.hypotheticalText}</p>
          <button className="ghost" onClick={onReset}>{VERDICT.resetToReal}</button>
        </>
      );
    case "no_recorded_value":
      return <NoLabel title={VERDICT.none}>{VERDICT.noRecordedValue(owner)}</NoLabel>;
    case "unknown_name":
      return <NoLabel title={VERDICT.none}>{listed ? VERDICT.notChosen : VERDICT.unknownName(name)}</NoLabel>;
    default:
      return <NoLabel title={VERDICT.none}>{VERDICT.noName}</NoLabel>;
  }
}

function NoLabel({ title, children }) {
  return (
    <>
      <p className="no-label">{title}</p>
      {children && <p className="say">{children}</p>}
    </>
  );
}

/** A dot left of, inside or right of a box: below, inside or above the usual range. */
function LabelIcon({ label }) {
  const dot = { undervalued: 4, fairly_valued: 22, overvalued: 40 }[label];
  return (
    <svg viewBox="0 0 44 24" aria-hidden="true">
      <rect x="13" y="4" width="18" height="16" rx="3" />
      <circle cx={dot} cy="12" r="4" />
    </svg>
  );
}

/** The new prediction in words, for screen readers. */
export const resultWord = ({ status, label }) =>
  status === "labelled" ? VERDICT[label] : status === "hypothetical" ? VERDICT.hypothetical : VERDICT.none;

/** What stands above the number on the Stats slide. */
export const resultTitle = ({ status }) => (status === "hypothetical" ? FORM.predictedHypothetical : FORM.predicted);
