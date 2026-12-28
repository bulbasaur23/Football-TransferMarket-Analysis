import { BUTTONS, EMPTY, PAGE } from "../text.js";

const REASONS = { ready: EMPTY.nothingSet, backend_off: EMPTY.backendOff, server_error: EMPTY.serverError };

/** What a result slide shows while there is no result. */
export default function EmptySlide({ slide, status, allSet, onGoToStats }) {
  if (status === "loading") {
    return (
      <div className="empty">
        <h1>{PAGE.loading}</h1>
        <div className="shapes" aria-hidden="true"><i /><i /><i /></div>
      </div>
    );
  }
  return (
    <div className="empty">
      <h1>{allSet ? EMPTY.noPrediction : slide.emptyTitle}</h1>
      <p className="say">{slide.emptyText}</p>
      {!allSet && <p className="quiet">{REASONS[status]}</p>}
      <button className="main" onClick={onGoToStats}>{BUTTONS.toStats}</button>
    </div>
  );
}
