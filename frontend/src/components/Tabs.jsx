/** The four slides as tabs. Arrow keys, Home and End move between them. */
export default function Tabs({ label, slides, current, onChange }) {
  function move(event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return; // a browser shortcut, such as Alt+Left for Back
    const last = slides.length - 1;
    const next = {
      ArrowRight: current === last ? 0 : current + 1,
      ArrowLeft: current === 0 ? last : current - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onChange(next);
    event.currentTarget.children[next].focus();
  }

  return (
    <div className="tabs" role="tablist" aria-label={label} onKeyDown={move}>
      {slides.map((slide, index) => (
        <button
          key={slide.id}
          id={`tab-${slide.id}`}
          role="tab"
          data-name={slide.name}
          aria-selected={index === current}
          aria-controls={slide.id}
          tabIndex={index === current ? 0 : -1}
          onClick={() => onChange(index)}
        >
          {slide.name}
        </button>
      ))}
    </div>
  );
}
