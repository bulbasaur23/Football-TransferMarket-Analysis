import { useEffect, useRef } from "react";
import { spokenEuros, writeValue } from "../format.js";
import { fromPosition, keyTarget, toPosition } from "../inputs.js";
import { FORM, INPUT_NAMES, PAGE } from "../text.js";

/**
 * One of the 17 inputs: its name, its control, a short help text and room for a message.
 * "real" is the player's own value, if there is a player. "clash" says that the value doesn't fit the others.
 * "typed" is the text in the box while somebody is typing, otherwise null.
 * "isLeaving" says that the message came up while the visitor was leaving the box.
 * onSet gets the wanted value, onType the new text (null to give up), and onFinish says that the text is complete,
 * with true if the box is being left.
 */
export default function Field({ input, value, real, position, message, isLeaving, clash, typed, onSet, onType, onFinish }) {
  const field = useRef(null);
  const showAll = () => field.current.scrollIntoView({ block: "nearest" });
  useEffect(() => {
    if (message && !isLeaving) showAll(); // a page that moves now would make the visitor's tap miss
  }, [message]);

  const unset = value === undefined;
  const changed = real !== undefined && value !== real;
  const kinds = { unset, changed, wrong: clash, money: input.key.endsWith("_eur") };
  const about = {
    "aria-describedby": clash ? `${input.key}-help clash` : `${input.key}-help`,
    "aria-invalid": clash || undefined,
  };
  return (
    <div
      ref={field}
      className={["field", ...Object.keys(kinds).filter((kind) => kinds[kind])].join(" ")}
      onFocus={(event) => event.target.matches(":focus-visible") && showAll()}
    >
      <label htmlFor={input.key}>{INPUT_NAMES[input.key]}</label>
      {input.choices ? (
        <Dropdown id={input.key} about={about} choices={input.choices} value={value} onSet={onSet} />
      ) : (
        <>
          <NumberBox about={about} input={input} value={value} typed={typed} onType={onType} onFinish={onFinish} />
          <Slider about={about} input={input} value={value} real={changed ? real : undefined} position={position} onSet={onSet} />
        </>
      )}
      <p className="help" id={`${input.key}-help`}>{input.help}</p>
      {/* Only visible on a phone. Screen readers get the same words from the lines under the form. */}
      {message && <p className="field-message" aria-hidden="true">{message}</p>}
    </div>
  );
}

function Dropdown({ id, about, choices, value, onSet }) {
  return (
    <select {...about} id={id} value={value ?? ""} onChange={(event) => onSet(event.target.value)}>
      <option value="" disabled>{FORM.choose}</option>
      {choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
    </select>
  );
}

/** The exact number. What is typed counts after Enter or when the box is left. Escape brings the old number back. */
function NumberBox({ about, input, value, typed, onType, onFinish }) {
  function handleKey(event) {
    if (event.key === "Enter") onFinish(false);
    if (event.key === "Escape") onType(null);
  }
  return (
    <input
      {...about}
      id={input.key}
      className="box"
      inputMode="decimal"
      autoComplete="off"
      placeholder={PAGE.notSet}
      value={typed ?? (value === undefined ? "" : writeValue(input, value))}
      onChange={(event) => onType(event.target.value)}
      onFocus={(event) => event.target.select()}
      onBlur={() => onFinish(true)}
      onKeyDown={handleKey}
    />
  );
}

/** The value in words, for screen readers. */
function sayValue(input, value) {
  if (value === undefined) return PAGE.notSet;
  return input.key.endsWith("_eur") ? spokenEuros(value, 3) : writeValue(input, value);
}

/** The slider runs from 0 to 1, and CSS draws it from four numbers: value, typical range and real value. */
function Slider({ about, input, value, real, position, onSet }) {
  const typical = input.typical[position ?? "all"];
  const places = {
    "--at": value === undefined ? 0 : toPosition(input, value),
    "--low": toPosition(input, typical.low),
    "--high": toPosition(input, typical.high),
    "--real": real === undefined ? undefined : toPosition(input, real),
  };

  function handleKey(event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return; // such as Alt + Left, which goes back
    const wanted = keyTarget(input, value, event.key);
    if (wanted === null) return;
    event.preventDefault(); // the browser would move the slider by its own steps
    onSet(wanted);
  }
  // A click at the very start of a slider that is not set moves nothing, but it still means the lowest number.
  const handleClick = () => value === undefined && onSet(input.min);

  return (
    <div className="slider" style={places}>
      <i className="rail" />
      <i className="fill" />
      <i className="typical" />
      {real !== undefined && <i className="real" />}
      <input
        {...about}
        type="range"
        min="0"
        max="1"
        step="any"
        value={places["--at"]}
        aria-label={INPUT_NAMES[input.key]}
        aria-valuetext={sayValue(input, value)}
        onChange={(event) => onSet(fromPosition(input, Number(event.target.value)))}
        onClick={handleClick}
        onKeyDown={handleKey}
      />
    </div>
  );
}
