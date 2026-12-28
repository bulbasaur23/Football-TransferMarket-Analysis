import { useEffect, useState } from "react";

const PAUSE = 800; // milliseconds, so that a screen reader isn't interrupted by every step of a slider

/** Text for screen readers only. New words are read after a pause, and old ones go at once. */
export default function Spoken({ text }) {
  const [said, setSaid] = useState("");

  useEffect(() => {
    setSaid("");
    const timer = setTimeout(() => setSaid(text), PAUSE);
    return () => clearTimeout(timer);
  }, [text]);

  return <p id="spoken" className="spoken-only" role="status">{text && said}</p>;
}
