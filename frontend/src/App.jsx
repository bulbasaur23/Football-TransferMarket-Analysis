import { useEffect, useRef, useState } from "react";
import { getOptions, getPlayer, getPlayers } from "./api.js";
import EmptySlide from "./components/EmptySlide.jsx";
import Home from "./components/Home.jsx";
import Notice from "./components/Notice.jsx";
import StatsSlide from "./components/StatsSlide.jsx";
import Tabs from "./components/Tabs.jsx";
import { describeInputs, firstClash } from "./inputs.js";
import { ALL_INPUTS, BUTTONS, fixFirst, FORM, PAGE, setCount, SITE_NAME, SLIDES, stillNeeded } from "./text.js";

const HOME = -1; // the opening page. The slides are 0 to 3.
const STATS = 0;

export default function App() {
  const form = useFormData();
  const stats = useStats();
  const { view, move, show } = useView();
  const panels = useRef({});
  const moveFocus = useRef(false);

  const atHome = view === HOME;
  const formLoading = form.loading && !form.options; // a form that is already there stays
  const status = formLoading ? "loading" : form.options ? "ready" : form.problem;
  const missing = ALL_INPUTS.filter((key) => !(key in stats.inputs));
  const count = formLoading || stats.loading ? PAGE.loading : setCount(ALL_INPUTS.length - missing.length);

  const clash = form.options && firstClash(form.options, stats.inputs);

  // The button that was pressed may go away, so the focus moves to the page or slide.
  function showAndFocus(next) {
    moveFocus.current = true;
    show(next);
  }
  useEffect(() => {
    const panel = panels.current[view];
    const search = moveFocus.current === "search" && panel.querySelector(".search input:not([disabled])");
    if (moveFocus.current) (search || panel).focus({ preventScroll: true });
    moveFocus.current = false;
  });

  function choosePlayer(player) {
    stats.load(player);
    showAndFocus(STATS);
  }

  function tryAgain() {
    if (!form.problem) return choosePlayer(stats.problem.player);
    form.load();
    moveFocus.current = true;
  }

  const keepPanel = (place) => (panel) => { panels.current[place] = panel; };

  return (
    <>
      <header className="top wrap">
        {atHome ? <span className="brand">{SITE_NAME}</span> : (
          <div className="brand"><button onClick={() => showAndFocus(HOME)}>{SITE_NAME}</button></div>
        )}
        {!atHome && <Tabs label={PAGE.slides} slides={SLIDES} current={view} onChange={show} />}
        {!atHome && <span className={view < 2 ? "mini repeated" : "mini"}>{count}</span>}
      </header>
      <div className="wrap" role="alert">
        {form.problem && <Notice code={form.problem} onRetry={tryAgain} />}
        {!form.problem && stats.problem && (
          <Notice code={stats.problem.code} player={stats.problem.player.name} onRetry={tryAgain} />
        )}
      </div>
      <main>
        {atHome ? (
          <div className="home wrap" tabIndex={-1} ref={keepPanel(HOME)}>
            <Home
              players={form.players}
              loading={form.loading}
              hasStats={missing.length < ALL_INPUTS.length}
              onChoose={choosePlayer}
              onOwnStats={() => showAndFocus(STATS)}
            />
          </div>
        ) : SLIDES.map((slide, index) => (
          <section
            key={slide.id}
            id={slide.id}
            className="slide wrap"
            role="tabpanel"
            aria-labelledby={`tab-${slide.id}`}
            tabIndex={-1}
            hidden={index !== view}
            data-move={move}
            ref={keepPanel(index)}
          >
            {index !== view ? null : index === STATS ? (
              <StatsSlide
                status={status}
                options={form.options}
                players={form.players}
                listLoading={form.loading}
                stats={stats}
                count={count}
                clash={clash}
                onReset={() => { stats.reset(); moveFocus.current = true; }}
                onClear={() => { stats.clear(); moveFocus.current = "search"; }}
              />
            ) : (
              <EmptySlide
                slide={slide}
                status={stats.loading ? "loading" : status}
                allSet={!missing.length}
                onGoToStats={() => showAndFocus(STATS)}
              />
            )}
          </section>
        ))}
      </main>
      {!atHome && (
        <nav className="foot wrap" aria-label={PAGE.footer}>
          {view === STATS && (
            <p className="need">{form.options && !stats.loading && nextStep(missing, clash)}</p>
          )}
          {view > STATS && <button className="ghost" onClick={() => showAndFocus(view - 1)}>{BUTTONS.back}</button>}
          {view === STATS && <button className="main" aria-disabled="true">{SLIDES[STATS].next}</button>}
        </nav>
      )}
    </>
  );
}

/** What the visitor still has to do before there can be a prediction. */
function nextStep(missing, clash) {
  if (clash) return fixFirst(clash.key);
  return missing.length ? stillNeeded(missing) : FORM.noPrediction;
}

/** Which page is open. The address ends in #stats, #value and so on, so the browser's Back button works. */
function useView() {
  const [shown, setShown] = useState({ view: viewInAddress(), move: null });

  useEffect(() => {
    const follow = () => setShown({ view: viewInAddress(), move: null });
    window.addEventListener("popstate", follow);
    return () => window.removeEventListener("popstate", follow);
  }, []);

  function show(next) {
    const address = next === HOME ? window.location.pathname : `#${SLIDES[next].id}`;
    // Back leads from any slide to the opening page, not through every slide that was open.
    if (shown.view === HOME || next === HOME) window.history.pushState(null, "", address);
    else window.history.replaceState(null, "", address);
    setShown({ view: next, move: next < shown.view ? "back" : "next" });
    window.scrollTo(0, 0);
  }
  return { ...shown, show };
}

const viewInAddress = () => SLIDES.findIndex((slide) => `#${slide.id}` === window.location.hash); // -1 is HOME

const NO_STATS = { player: null, real: null, name: "", inputs: {}, loading: null, problem: null };

/**
 * The stats on the page. "player" is the chosen player and "real" their own stats. "name" is the text in the
 * search box, with or without a chosen player. "loading" is the player whose stats are on their way.
 */
function useStats() {
  const [stats, setStats] = useState(NO_STATS);
  const newest = useRef(0);

  async function load(player) {
    const request = ++newest.current;
    const settle = (change) => { if (request === newest.current) setStats(change); }; // only the newest choice counts
    setStats((before) => ({ ...before, loading: player, problem: null }));
    try {
      const { inputs, ...loaded } = await getPlayer(player.id);
      settle({ ...NO_STATS, player: loaded, real: inputs, name: loaded.name, inputs });
    } catch (error) {
      const code = error.code === "backend_off" ? "backend_stopped" : "player_missing";
      settle((before) => ({ ...before, loading: null, problem: { code, player } }));
    }
  }
  const change = (inputs) => setStats((before) => ({ ...before, inputs }));
  const reset = () => change(stats.real);

  /** A new name lets go of the player, also of one that is still loading. The numbers stay. */
  function rename(name) {
    newest.current++;
    setStats((before) => ({ ...before, player: null, real: null, name, loading: null }));
  }
  function clear() {
    newest.current++;
    setStats(NO_STATS);
  }
  return { ...stats, load, change, reset, rename, clear };
}

/** Load what the form needs. "problem" is the code of the notice to show, or null. */
function useFormData() {
  const [data, setData] = useState({ options: null, players: [], loading: true, problem: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    Promise.allSettled([getOptions(), getPlayers()]).then(([options, players]) => {
      if (!current) return;
      setData((before) => ({
        options: options.value ? describeInputs(options.value.inputs) : before.options, // a form that is already there stays
        players: players.value ?? before.players,
        loading: false,
        problem: options.reason ? noticeFor(options.reason) : players.reason ? "list_missing" : null,
      }));
    });
    return () => { current = false; };
  }, [attempt]);

  function load() {
    setData((before) => ({ ...before, loading: true, problem: null }));
    setAttempt((before) => before + 1);
  }
  return { ...data, load };
}

const noticeFor = (error) => (error.code === "backend_off" ? "backend_off" : "server_error");
