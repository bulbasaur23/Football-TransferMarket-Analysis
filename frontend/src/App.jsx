import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { getOptions, getPlayer, getPlayers } from "./api.js";
import EmptySlide from "./components/EmptySlide.jsx";
import Home from "./components/Home.jsx";
import Notice from "./components/Notice.jsx";
import SimilarSlide from "./components/SimilarSlide.jsx";
import Spoken from "./components/Spoken.jsx";
import StatsSlide from "./components/StatsSlide.jsx";
import Tabs from "./components/Tabs.jsx";
import ValueSlide, { amountsOf, resultTitle, resultWord } from "./components/ValueSlide.jsx";
import WhySlide from "./components/WhySlide.jsx";
import { spokenEuros } from "./format.js";
import { describeInputs, firstClash } from "./inputs.js";
import { findPlayers, nameIn } from "./players.js";
import { refusedInput, usePrediction } from "./prediction.js";
import {
  ALL_INPUTS, BUTTONS, EMPTY, fixFirst, FORM, groupOf, missingCount, PAGE, SEARCH, setCount, SITE_NAME,
  SLIDES, spokenResult, stillNeeded,
} from "./text.js";

const HOME = -1; // the opening page. The slides are 0 to 3.
const STATS = 0;
const VALUE = 1;
const SIMILAR = 2;
const WHY = 3;

export default function App() {
  const form = useFormData();
  const stats = useStats();
  const { view, move, show } = useView();
  const panels = useRef({});
  const moveFocus = useRef(false);

  const atHome = view === HOME;
  const pageLoading = form.loading && !form.options; // a form that is already there stays
  const missing = ALL_INPUTS.filter((key) => !(key in stats.inputs));
  const complete = missing.length === 0;

  // Numbers that don't fit together are never sent. The backend may still refuse one.
  const misfit = form.options && firstClash(form.options, stats.inputs);
  const prediction = usePrediction(stats, complete, Boolean(form.options && complete && !misfit && !stats.loading));
  const refused = refusedInput(prediction.error);
  const clash = misfit || refused;
  const { result, current } = prediction;

  const [group, setGroup] = useState(0); // the open group of stats
  const [pick, setPick] = useState({}); // the similar player to compare with. A new answer starts with the first one.
  const picked = result && pick.answer === result.answer ? pick.index : 0;

  // Why there is no prediction for these stats, although all of them are set
  let whyNot = null;
  if (clash) whyNot = fixFirst(clash.key);
  else if (prediction.error) whyNot = prediction.error.code === "backend_off" ? EMPTY.backendOff : EMPTY.serverError;
  const noForm = form.problem === "backend_off" ? EMPTY.backendOff : EMPTY.serverError; // why the form is missing
  const old = { word: prediction.waiting ? FORM.updating : FORM.notUpdated, reason: prediction.waiting ? null : whyNot };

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
    showAndFocus(VALUE);
  }
  function resetStats() {
    stats.reset();
    moveFocus.current = true;
  }

  /** Go on to the value, or to the input that needs attention: first a wrong one, as nextStep says, then a missing one. */
  function seeValue() {
    if (!blocked) return showAndFocus(VALUE);
    const key = clash?.key ?? missing[0];
    if (key) flushSync(() => setGroup(groupOf(key))); // the input has to be on the page before it can get the focus
    document.getElementById(key)?.focus();
  }
  const blocked = !result && !stats.loading && !(complete && !clash);

  /** The most urgent problem, with what "Try again" does about it. */
  function findProblem() {
    const formProblem = { code: form.problem, retry: form.load };
    if (form.problem && form.problem !== "list_missing") return formProblem;
    if (stats.problem) {
      const { code, player } = stats.problem;
      return { code, player: player.name, retry: () => (atHome ? choosePlayer(player) : stats.load(player)) };
    }
    if (prediction.trouble && !refusedInput(prediction.trouble)) {
      return { code: prediction.trouble.code === "backend_off" ? "backend_stopped" : "server_error", retry: prediction.retry };
    }
    return form.problem ? formProblem : null;
  }
  const problem = findProblem();
  function tryAgain() {
    problem.retry();
    moveFocus.current = true;
  }

  // The number that is always in view: the predicted value, or how many stats are set
  const amounts = result && amountsOf(result.answer, result.question.inputs, current);
  const comparison = result?.answer.comparison;
  let number = { title: PAGE.statsSet, text: setCount(ALL_INPUTS.length - missing.length) };
  if (result) number = { title: current ? resultTitle(comparison) : old.word, text: amounts.value, old: !current };
  else if (pageLoading || stats.loading) number = { title: "", text: PAGE.loading };

  // A player's name stands next to stats only if they are this player's real ones
  const isReal = ["labelled", "no_recorded_value"].includes(comparison?.status);
  const realPlayer = isReal ? result.player.name : null;

  const typedName = stats.player ? "" : nameIn(stats.name);
  const listed = findPlayers(form.players, typedName).length > 0;

  function drawSlide(slide, index) {
    if (index === STATS) {
      return (
        <StatsSlide
          status={pageLoading ? "loading" : form.options ? "ready" : form.problem}
          noForm={noForm}
          options={form.options}
          players={form.players}
          listLoading={form.loading}
          stats={stats}
          number={number}
          clash={clash}
          group={group}
          onGroup={setGroup}
          onReset={resetStats}
          onClear={() => { stats.clear(); setGroup(0); moveFocus.current = "search"; }}
        />
      );
    }
    if (result && index === VALUE) {
      return (
        <ValueSlide
          answer={result.answer}
          inputs={result.question.inputs}
          current={current}
          old={old}
          owner={result.player?.name ?? (listed ? null : typedName || null)}
          name={typedName}
          listed={listed}
          onReset={resetStats}
        />
      );
    }
    if (result && index === SIMILAR) {
      return (
        <SimilarSlide
          answer={result.answer}
          current={current}
          leagues={Object.fromEntries(form.options.league.choices.map(({ value, label }) => [value, label]))}
          player={isReal ? result.player : null}
          inputs={result.question.inputs}
          picked={picked}
          onPick={(place) => setPick({ answer: result.answer, index: place })}
          onUse={(player) => { stats.load(player); showAndFocus(STATS); }}
        />
      );
    }
    if (result && index === WHY) {
      return (
        <WhySlide answer={result.answer} current={current} player={realPlayer} position={result.question.inputs.position} />
      );
    }
    let reason = missing.length === ALL_INPUTS.length ? EMPTY.nothingSet : missingCount(missing.length);
    if (!form.options) reason = noForm;
    return (
      <EmptySlide
        slide={slide}
        busy={pageLoading || stats.loading ? PAGE.loading : prediction.waiting ? EMPTY.workingOut : null}
        failed={whyNot}
        reason={complete ? null : reason}
        onGoToStats={() => showAndFocus(STATS)}
      />
    );
  }

  const keepPanel = (place) => (panel) => { panels.current[place] = panel; };

  return (
    <>
      <header className="top wrap">
        {atHome ? <span className="brand">{SITE_NAME}</span> : (
          <div className="brand"><button onClick={() => showAndFocus(HOME)}>{SITE_NAME}</button></div>
        )}
        {!atHome && <Tabs label={PAGE.slides} slides={SLIDES} current={view} onChange={show} />}
        {!atHome && (
          <span className={view < 2 ? "mini repeated" : "mini"}>
            {result && !current && <small>{old.word}</small>}
            {current && comparison.status === "hypothetical" && <small className="made-up">{FORM.hypothetical}</small>}{" "}
            <span className={number.old ? "old" : undefined}>{number.text}</span>
          </span>
        )}
      </header>
      <div className="wrap" role="alert">
        {problem && <Notice key={problem.code} code={problem.code} player={problem.player} onRetry={tryAgain} />}
      </div>
      <Spoken
        text={current && !atHome
          ? spokenResult(spokenEuros(result.answer.predicted_value_eur, amounts.decimals), resultWord(comparison)) : ""}
      />
      <main>
        {atHome ? (
          <div className="home wrap" tabIndex={-1} ref={keepPanel(HOME)}>
            <Home
              players={form.players}
              loading={form.loading}
              noList={form.options ? SEARCH.listMissing : noForm}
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
            {index === view && drawSlide(slide, index)}
          </section>
        ))}
      </main>
      {!atHome && (
        <nav className="foot wrap" aria-label={PAGE.footer}>
          {view === STATS && (
            <p className="need">{form.options && !stats.loading && nextStep(missing, clash, prediction)}</p>
          )}
          {view > STATS && <button className="ghost" onClick={() => showAndFocus(view - 1)}>{BUTTONS.back}</button>}
          {view === STATS && <button className="main" aria-disabled={blocked} onClick={seeValue}>{SLIDES[STATS].next}</button>}
          {view > STATS && result && SLIDES[view].next && (
            <button className="main" onClick={() => showAndFocus(view + 1)}>{SLIDES[view].next}</button>
          )}
        </nav>
      )}
    </>
  );
}

/** What the visitor still has to do before there can be a prediction. */
function nextStep(missing, clash, { result, waiting }) {
  if (clash) return fixFirst(clash.key);
  if (missing.length) return stillNeeded(missing);
  if (result) return "";
  return waiting ? FORM.workingOut : FORM.noPrediction;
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
  // A visitor who goes on with these stats no longer wants a player that didn't load.
  const change = (inputs, problem = null) => setStats((before) => ({ ...before, inputs, problem }));
  const reset = () => change(stats.real);

  /** A new name lets go of the player, also of one that is still loading. The numbers stay. */
  function rename(name) {
    newest.current++;
    setStats((before) => ({ ...before, player: null, real: null, name, loading: null, problem: null }));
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
