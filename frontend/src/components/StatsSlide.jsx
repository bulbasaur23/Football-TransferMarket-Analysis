import { useRef, useState } from "react";
import { writeValue } from "../format.js";
import { nearestPossible, readNumber } from "../inputs.js";
import {
  ALL_INPUTS, changes, FORM, GROUPS, INPUT_NAMES, loadingPlayer, PAGE, playerLine, POSITIONS, typicalRange,
} from "../text.js";
import Field from "./Field.jsx";

/**
 * The 17 inputs in three groups. "player" is the chosen player and "real" their own stats, "loading" is the
 * player whose stats are on their way. "clash" is a number that doesn't fit the others, as { key, text }.
 */
export default function StatsSlide({ status, options, inputs, player, real, loading, count, clash, onChange }) {
  const [message, setMessage] = useState({}); // the last thing the form said about an input
  const [typing, setTyping] = useState(null); // the box somebody is typing in, as { key, text }
  const waiting = status === "loading" || loading;
  const said = message.about === inputs ? message : {}; // it is over as soon as any stat changes

  /** Set one input to the wanted value. A number that is still being typed somewhere else counts first. */
  function set(key, wanted) {
    const typed = typing && typing.key !== key ? setOne(options, inputs, typing.key, readTyped()) : { inputs, text: "" };
    const result = setOne(options, typed.inputs, key, wanted);
    if (result.inputs !== inputs) onChange(result.inputs);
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
  const remember = () => { before.current = { inputs, message, typing }; };
  function undo() {
    if (before.current.inputs !== inputs) onChange(before.current.inputs);
    setMessage(before.current.message);
    setTyping(before.current.typing);
  }

  /** What stands under an input on a phone. */
  const messageAt = (key) => [said.key === key && said.text, clash?.key === key && clash.text].filter(Boolean).join(" ");

  return (
    <>
      <div className="stats-top">
        <div>
          <h1>{(loading ?? player)?.name ?? PAGE.statsTitle}</h1>
          <p className="quiet" role="status">{loading ? loadingPlayer(loading.name) : aboutPlayer(player, real, inputs, options)}</p>
        </div>
        <p className="live">
          {!waiting && PAGE.statsSet}
          <strong>{count}</strong>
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

/** The line under the name: who the player is, or what is different from their real stats. */
function aboutPlayer(player, real, inputs, options) {
  if (!player) return "";
  const changed = ALL_INPUTS.filter((key) => inputs[key] !== real[key]);
  if (!changed.length) return playerLine(player.clubs, inputs.position, inputs.age);
  const write = (key, value) => {
    if (value === undefined) return FORM.notSet;
    return key === "position" ? POSITIONS[value].one : writeValue(options[key], value);
  };
  return changes(changed.map((key) => ({ key, now: write(key, inputs[key]), real: write(key, real[key]) })));
}
