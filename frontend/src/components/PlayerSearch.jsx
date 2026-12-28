import { useCombobox } from "downshift";
import { useState } from "react";
import { cleanName, findPlayers } from "../players.js";
import { firstPlayers, playerDetails, playersFound, SEARCH, unknownPlayer } from "../text.js";

const LONGEST_LIST = 50;
const {
  InputBlur, InputChange, InputClick, InputKeyDownArrowUp, InputKeyDownEnter,
} = useCombobox.stateChangeTypes;

/**
 * Everything a search needs to know. "matches" is null while nobody searches.
 * "active" is the player that Enter would pick.
 */
export function usePlayerSearch(players, onChoose) {
  const [text, setText] = useState("");
  const matches = findPlayers(players, text);
  const listed = matches.slice(0, LONGEST_LIST);

  const box = useCombobox({
    items: listed,
    inputValue: text,
    selectedItem: null, // the page remembers the player, not the box
    itemToString: (player) => player?.name ?? "",
    onInputValueChange: ({ type, inputValue }) => type !== InputChange && setText(inputValue),
    onSelectedItemChange: ({ selectedItem }) => selectedItem && onChoose(selectedItem),
    stateReducer: (before, { type, changes }) => adjust(before, type, changes, players),
  });
  // Typed letters are stored at once. The library reports them later, and fast typing would lose some.
  const onChange = (event) => setText(event.target.value);
  return { ...box, text, matches: cleanName(text) ? matches : null, listed, onChange, active: listed[box.highlightedIndex] };
}

/** Change some habits of the library's search box. */
function adjust(before, type, changes, players) {
  const next = { ...changes };
  if (type === InputBlur || type === InputKeyDownArrowUp) {
    // Only Enter and a click pick a player, not leaving the box or Alt and the up arrow.
    next.selectedItem = before.selectedItem;
    next.inputValue = before.inputValue;
  }
  if (type === InputClick) next.isOpen = true;
  if (type === InputKeyDownEnter && before.highlightedIndex < 0) next.isOpen = before.isOpen; // nobody to pick yet
  if (!cleanName(next.inputValue)) next.isOpen = false;

  // A single match is always ready for Enter.
  const single = next.isOpen && findPlayers(players, next.inputValue).length === 1;
  if (single) next.highlightedIndex = 0;
  else if (type === InputChange) next.highlightedIndex = -1;
  return next;
}

/** The search box and its list of names. "replaces" is true when a choice would overwrite stats. */
export default function PlayerSearch({ search, label, placeholder, disabled, replaces }) {
  const { text, matches, listed, isOpen, highlightedIndex, onChange } = search;
  const { getInputProps, getMenuProps, getItemProps } = search;
  return (
    <div className="search">
      <div className="search-box">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m21 21-5.5-5.5M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z" />
        </svg>
        <input {...getInputProps({ "aria-label": label, placeholder, disabled, onChange, spellCheck: false })} />
      </div>
      {/* The hint stays on the page while it is empty, so that screen readers notice its first words. */}
      <div className="names" data-open={isOpen || null}>
        <p role="status">{isOpen && <Hint text={text.trim()} found={matches.length} replaces={replaces} />}</p>
        <ul {...getMenuProps({ "aria-label": SEARCH.list })} hidden={!isOpen}>
          {isOpen && listed.map((player, index) => (
            <li key={player.id} {...getItemProps({ item: player, index })} data-active={index === highlightedIndex || null}>
              <b>{player.name}</b>
              <span>{playerDetails(player.clubs, player.position, player.birth_year)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Hint({ text, found, replaces }) {
  if (!found) {
    const unknown = unknownPlayer(text);
    return <><b>{unknown.title}</b> <span>{unknown.text}</span></>;
  }
  return (
    <>
      <span>{found > LONGEST_LIST ? firstPlayers(found, LONGEST_LIST) : playersFound(found)}</span>
      {replaces && <span className="line">{SEARCH.replaces}</span>}
    </>
  );
}
