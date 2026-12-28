import { useState } from "react";
import { HOME, SEARCH } from "../text.js";
import Pitch from "./Pitch.jsx";
import PlayerSearch, { usePlayerSearch } from "./PlayerSearch.jsx";

/** The opening page: one question, the search, and all players on a pitch. "noList" says why nobody can be found. */
export default function Home({ players, loading, noList, hasStats, onChoose, onOwnStats }) {
  const [text, setText] = useState("");
  const search = usePlayerSearch({ players, text, onText: setText, onChoose });
  const noPlayers = players.length === 0;
  return (
    <>
      <div className="question">
        <h1>{HOME.title}</h1>
        <PlayerSearch
          search={search}
          label={SEARCH.placeholder}
          placeholder={loading && noPlayers ? SEARCH.loading : SEARCH.placeholder}
          disabled={noPlayers}
          replaces={hasStats}
        />
        {noPlayers && !loading && <p className="quiet">{noList}</p>}
        <button className="ghost" onClick={onOwnStats}>{HOME.ownStats}</button>
      </div>
      <Pitch players={players} found={search.matches} active={search.active} />
    </>
  );
}
