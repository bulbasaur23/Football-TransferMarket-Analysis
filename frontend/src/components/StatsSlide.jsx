import { useRef, useState } from "react";
import { writeValue } from "../format.js";
import { nearestPossible, readNumber } from "../inputs.js";
import {
  ALL_INPUTS, changes, FORM, GROUPS, INPUT_NAMES, loadingPlayer, PAGE, playerLine, POSITIONS, SEARCH, typicalRange,
} from "../text.js";
import Field from "./Field.jsx";
import PlayerSearch, { usePlayerSearch } from "./PlayerSearch.jsx";

/**
 * The player search and the 17 inputs in three groups. "players" and "listLoading" are for the search.
 * "noForm" says why the inputs are missing, if they are. "stats" is what useStats returns. "number" is what stands at the top right, as { title, text, old }.
 * "clash" is a number that doesn't fit the others, as { key, text }.
 */
export default function StatsSlide({ status, noForm, options, players, listLoading, stats, number, clash, onReset, onClear }) {
  const { player, real, name, inputs, loading } = stats;
  const [message, setMessage] = useState({}); // the last thing the form said about an input
  const [typing, setTyping] = useState(null); // the box somebody is typing in, as { key, text }
  const waiting = status === "loading" || loading;
  const said = message.about === inputs ? message : {}; // it is over as soon as any stat changes

  /** Set one input to the wanted value. A number that is still being typed somewhere else counts first. */
  function set(key, wanted) {
    const typed = typing && typing.key !== key ? setOne(options, inputs, typing.key, readTyped()) : { inputs, text: "" };
    const result = setOne(options, typed.inputs, key, wanted);
    if (result.inputs !== inputs) stats.change(result.inputs);
    setTyping(null);

    let next = {};
    if (result.text) next = { key, text: result.text };
    // Dragging a slider sets it many times. What was said about the typed number stays until the next action.
    else if (typed.text) next = { key: typing.key, text: typed.text, during: key };
    else if (said.during === key) next = said;
    // A new number makes React replace the text, so a screen reader reads the same words again.
    setMessage({ number: (message.number ?? 0) + 1, ...next, about: result.inputs });
  }

  const readTyped = () => readNumber(options[typing.key], typing.text);
  const finishTyping = () => typing && set(typing.key, readTyped());

  // A finger that wants to scroll may land on a slider and move it. Then everything goes back to how it was.
  const before = useRef(null);
  const remember = () => { before.current = { inputs, problem: stats.problem, message, typing }; };
  function undo() {
    if (before.current.inputs !== inputs) stats.change(before.current.inputs, before.current.problem);
    setMessage(before.current.message);
    setTyping(before.current.typing);
  }

  /** What stands under an input on a phone. */
  const messageAt = (key) => [said.key === key && said.text, clash?.key === key && clash.text].filter(Boolean).join(" ");

  const search = usePlayerSearch({
    players, text: loading?.name ?? name, chosen: Boolean(loading ?? player), onText: stats.rename, onChoose: stats.load,
  });
  const noPlayers = players.length === 0;
  const changed = player ? ALL_INPUTS.filter((key) => inputs[key] !== real[key]) : [];
  const hasStats = Object.keys(inputs).length > 0;

  /** The line under the name. */
  function aboutName() {
    if (loading) return loadingPlayer(loading.name);
    if (!options && !waiting) return noForm;
    if (changed.length) return describeChanges(changed, inputs, real, options);
    if (player) return playerLine(player.clubs, inputs.position, inputs.age);
    if (search.isOpen) return ""; // the list has its own text
    if (search.matches) return search.matches.length ? SEARCH.notChosen : SEARCH.notInList;
    return noPlayers && status === "ready" && !listLoading ? SEARCH.listMissing : SEARCH.optional;
  }

  return (
    <>
      <h1 className="spoken-only">{PAGE.statsTitle}</h1>
      <div className="stats-top">
        <div className="name">
          <PlayerSearch
            search={search}
            label={SEARCH.label}
            placeholder={listLoading && noPlayers ? SEARCH.loading : SEARCH.placeholder}
            disabled={noPlayers}
            replaces={hasStats}
            describedBy="about-player"
            asTitle
          />
          <p className="quiet" id="about-player" role="status">{aboutName()}</p>
        </div>
        <div className="actions">
          {changed.length > 0 && !loading && <button className="ghost" onClick={onReset}>{FORM.reset}</button>}
          {(hasStats || name) && !waiting && <button className="ghost" onClick={onClear}>{FORM.clear}</button>}
        </div>
        <p className="live">
          {number.title}
          <strong className={number.old ? "old" : undefined} style={{ "--letters": number.text.length }}>{number.text}</strong>
        </p>
      </div>
      <div className={waiting ? "stats waiting" : "stats"} onPointerDown={remember} onPointerCancel={undo}>
        {GROUPS.map((group) => (
          <section key={group.title}>
            <h2>{group.title}</h2>
            {group.inputs.map((key) => (
              options && !waiting ? (
                <Field
                  key={key}
                  input={options[key]}
                  value={inputs[key]}
                  real={real?.[key]}
                  position={inputs.position}
                  message={messageAt(key)}
                  clash={clash?.key === key}
                  typed={typing?.key === key ? typing.text : null}
                  onSet={(wanted) => set(key, wanted)}
                  onType={(text) => setTyping(text === null ? null : { key, text })}
                  onFinish={finishTyping}
                />
              ) : (
                <div className="field" key={key}>
                  <span>{INPUT_NAMES[key]}</span>
                  <div className="slider"><i className="rail" /></div>
                </div>
              )
            ))}
          </section>
        ))}
      </div>
      <div className="under">
        <div>
          <p className="message" role="status">{said.text && <span key={said.number}>{said.text}</span>}</p>
          <p className="clash" id="clash" role="alert">{clash?.text}</p>
        </div>
        {options && !waiting && <p className="legend">{typicalRange(inputs.position)}</p>}
      </div>
    </>
  );
}

/** Return the inputs with one of them set to the nearest possible value, and what there is to say about it. */
function setOne(options, inputs, key, wanted) {
  if (Number.isNaN(wanted)) return { inputs, text: FORM.notANumber };
  if (wanted === undefined) {
    const { [key]: removed, ...rest } = inputs;
    return { inputs: rest, text: "" };
  }
  const { value, reason } = nearestPossible(key, wanted, options, inputs);
  return { inputs: { ...inputs, [key]: value }, text: reason };
}

/** Say what is different from the player's real stats. */
function describeChanges(changed, inputs, real, options) {
  const write = (key, value) => {
    if (value === undefined) return FORM.notSet;
    return key === "position" ? POSITIONS[value].one : writeValue(options[key], value);
  };
  return changes(changed.map((key) => ({ key, now: write(key, inputs[key]), real: write(key, real[key]) })));
}
