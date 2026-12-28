import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { getOptions, getPlayers } from "./api.js";
import EmptySlide from "./components/EmptySlide.jsx";
import Notice from "./components/Notice.jsx";
import StatsSlide from "./components/StatsSlide.jsx";
import Tabs from "./components/Tabs.jsx";
import { ALL_INPUTS, BUTTONS, PAGE, setCount, SITE_NAME, SLIDES, stillNeeded } from "./text.js";

export default function App() {
  const { options, problem, load } = useFormData();
  const [shown, setShown] = useState({ slide: 0, move: null });
  const panels = useRef([]);

  const loading = !options && !problem;
  const status = loading ? "loading" : options ? "ready" : problem;
  const count = loading ? PAGE.loading : setCount(0);
  const { slide, move } = shown;

  function show(next) {
    setShown({ slide: next, move: next < slide ? "back" : "next" });
    window.scrollTo(0, 0);
  }

  // The button that was pressed may go away, so the focus moves to the slide.
  function showAndFocus(next) {
    flushSync(() => show(next));
    panels.current[next].focus({ preventScroll: true });
  }

  function tryAgain() {
    load();
    panels.current[slide].focus({ preventScroll: true });
  }

  return (
    <>
      <header className="top wrap">
        <span className="brand">{SITE_NAME}</span>
        <Tabs label={PAGE.slides} slides={SLIDES} current={slide} onChange={show} />
        <span className={slide < 2 ? "mini repeated" : "mini"}>{count}</span>
      </header>
      <div className="wrap" role="alert">
        {problem && <Notice code={problem} onRetry={tryAgain} />}
      </div>
      <main>
        {SLIDES.map((item, index) => (
          <section
            key={item.id}
            id={item.id}
            className="slide wrap"
            role="tabpanel"
            aria-labelledby={`tab-${item.id}`}
            tabIndex={-1}
            hidden={index !== slide}
            data-move={move}
            ref={(panel) => { panels.current[index] = panel; }}
          >
            {index !== slide ? null : index === 0 ? (
              <StatsSlide status={status} count={count} />
            ) : (
              <EmptySlide slide={item} status={status} onGoToStats={() => showAndFocus(0)} />
            )}
          </section>
        ))}
      </main>
      <nav className="foot wrap" aria-label={PAGE.footer}>
        {slide === 0 && <p className="need">{options && stillNeeded(ALL_INPUTS)}</p>}
        {slide > 0 && <button className="ghost" onClick={() => showAndFocus(slide - 1)}>{BUTTONS.back}</button>}
        {slide === 0 && <button className="main" aria-disabled="true">{SLIDES[0].next}</button>}
      </nav>
    </>
  );
}

/** Load what the form needs. "problem" is the code of the notice to show, or null. */
function useFormData() {
  const [data, setData] = useState({ options: null, players: [], problem: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    Promise.allSettled([getOptions(), getPlayers()]).then(([options, players]) => {
      if (!current) return;
      setData((before) => ({
        options: options.value ?? before.options, // a form that is already there stays
        players: players.value ?? before.players,
        problem: options.reason ? noticeFor(options.reason) : players.reason ? "list_missing" : null,
      }));
    });
    return () => { current = false; };
  }, [attempt]);

  function load() {
    setData((before) => ({ ...before, problem: null }));
    setAttempt((before) => before + 1);
  }
  return { ...data, load };
}

const noticeFor = (error) => (error.code === "backend_off" ? "backend_off" : "server_error");
