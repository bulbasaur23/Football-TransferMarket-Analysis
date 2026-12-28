import { useState } from "react";

const opened = new Set(); // what the visitor opened stays open, also after a visit to another slide

/** A line that opens to show more. */
export default function More({ id, title, children }) {
  const [open, setOpen] = useState(opened.has(id));

  function remember(event) {
    setOpen(event.currentTarget.open);
    if (event.currentTarget.open) opened.add(id);
    else opened.delete(id);
  }

  return (
    <details open={open} onToggle={remember}>
      <summary>{title}</summary>
      <div>{children}</div>
    </details>
  );
}
