import { useState } from "react";
import { BUTTONS, COMMAND, NOTICES } from "../text.js";

/** A problem with the backend, and what to do about it. "player" is the name of a player who didn't load. */
export default function Notice({ code, player, onRetry }) {
  const [copied, setCopied] = useState(false);
  const { title, text, showCommand } = NOTICES[code];

  async function copy() {
    try {
      await navigator.clipboard.writeText(COMMAND);
      setCopied(true);
    } catch {
      // The browser said no. The command is on the page, so it can be selected by hand.
    }
  }

  return (
    <div className="notice">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 3 2 21h20ZM12 10v5M12 17.5v1" />
      </svg>
      <p>
        <b>{typeof title === "function" ? title(player) : title}</b> {text}
        {showCommand && <code>{COMMAND}</code>}
      </p>
      {showCommand && <button className="ghost" onClick={copy}>{copied ? BUTTONS.copied : BUTTONS.copy}</button>}
      <button className="ghost" onClick={onRetry}>{BUTTONS.tryAgain}</button>
    </div>
  );
}
