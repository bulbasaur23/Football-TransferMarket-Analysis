import { useRef, useState } from "react";
import { writeValue } from "../format.js";
import { nearestPossible, readNumber } from "../inputs.js";
import {
  aboutInput, ALL_INPUTS, changes, FORM, groupChanged, groupClash, groupOf, GROUPS, groupSet, groupTitle, INPUT_NAMES, loadingPlayer,
  PAGE, playerLine, POSITIONS, SEARCH, typicalRange,
} from "../text.js";
import Field from "./Field.jsx";
import PlayerSearch, { usePlayerSearch } from "./PlayerSearch.jsx";

/**
 * The player search and the 17 inputs in four groups. "group" is the place of the open one, the others are away.
 * "players" and "listLoading" are for the search.
 * "noForm" says why the inputs are missing, if they are. "stats" is what useStats returns. "number" is what stands at the top right, as { title, text, old }.
 * "clash" is a number that doesn't fit the others, as { key, text }.
 */
export default function StatsSlide({ status, noForm, options, players, listLoading, stats, number, clash, group, onGroup, onReset, onClear }) {
  const { player, real, name, inputs, loading } = stats;
  const [message, setMessage] = useState({}); // the last thing the form said about an input
  const [typing, setTyping] = useState(null); // the box somebody is typing in, as { key, text }
  const waiting = status === "loading" || loading;
  const said = message.about === inputs ? message : {}; // it is over as soon as any stat changes

  /**
   * Set one input to the wanted value. A number that is still being typed somewhere else counts first.
   * "isLeaving" is true if the visitor is already on the way to something else on the page.
   */
  function set(key, wanted, isLeaving = false) {
    const typed = typing && typing.key !== key ? setOne(options, inputs, typing.key, readTyped()) : { inputs, text: "" };
    const result = setOne(options, typed.inputs, key, wanted);
    if (result.inputs !== inputs) stats.change(result.inputs);
    setTyping(null);

    let next = {};
    if (result.text) next = { key, text: result.text, isLeaving };
    // Dragging a slider sets it many times. What was said about the typed number stays until the next action.
    else if (typed.text) next = { key: typing.key, text: typed.text, isLeaving: true, during: key };
    else if (said.during === key) next = said;
    // A new number makes React replace the text, so a screen reader reads the same words again.
    setMessage({ number: (message.number ?? 0) + 1, ...next, about: result.inputs });
  }

  const readTyped = () => readNumber(options[typing.key], typing.text);
  const finishTyping = (isLeaving) => typing && set(typing.key, readTyped(), isLeaving);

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

  /** What a group's button says about its stats. The most urgent thing comes first. */
  function statusOf(each) {
    if (clash && each.inputs.includes(clash.key)) return { text: groupClash(clash.key), isWrong: true };
    const set = each.inputs.filter((key) => key in inputs).length;
    if (set < each.inputs.length) return { text: groupSet(set, each.inputs.length) };
    const different = each.inputs.filter((key) => changed.includes(key)).length;
    return different ? { text: groupChanged(different) } : null;
  }
  // On a phone, a message stands at its input. If that is in another group, it stands under the form instead.
  const away = (about) => (about?.key && groupOf(about.key) !== group ? "elsewhere" : "");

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
      <div className={waiting ? "stats waiting" : "stats"}>
        <div className="groups" role="group" aria-label={PAGE.statGroups}>
          {GROUPS.map((each, index) => (
            <GroupButton
              key={each.title}
              group={each}
              isOpen={index === group}
              status={options && !waiting ? statusOf(each) : null}
              onOpen={() => { finishTyping(true); onGroup(index); }}
            />
          ))}
        </div>
        <div>
          <section className="fields" onPointerDown={remember} onPointerCancel={undo}>
            <h2 className={GROUPS[group].unit ? undefined : "spoken-only"}>{groupTitle(GROUPS[group])}</h2>
            {GROUPS[group].inputs.map((key) => (
              options && !waiting ? (
                <Field
                  key={key}
                  input={options[key]}
                  value={inputs[key]}
                  real={real?.[key]}
                  position={inputs.position}
                  message={messageAt(key)}
                  isLeaving={said.key === key && said.isLeaving}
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
          <div className="under">
            <div>
              <p className={`message ${away(said)}`} role="status">{said.text && <span key={said.number}>{away(said) ? aboutInput(said.key, said.text) : said.text}</span>}</p>
              <p className={`clash ${away(clash)}`} id="clash" role="alert">{clash && (away(clash) ? aboutInput(clash.key, clash.text) : clash.text)}</p>
            </div>
            {options && !waiting && <p className="legend">{typicalRange(inputs.position)}</p>}
          </div>
        </div>
      </div>
    </>
  );
}

function GroupButton({ group: { title, unit, about }, isOpen, status, onOpen }) {
  const small = status ? status.text : unit ? null : about;
  return (
    <button aria-pressed={isOpen} onClick={onOpen}>
      <b>{title}</b>{" "}
      <small className={status?.isWrong ? "wrong" : undefined}>
        {unit && !status?.isWrong && <span className="unit">{unit}{status && ", "}</span>}
        {small && <span className={status ? "status" : "about"}>{small}</span>}
      </small>
    </button>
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
