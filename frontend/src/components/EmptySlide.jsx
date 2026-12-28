import { BUTTONS, EMPTY } from "../text.js";

/**
 * What a result slide shows while there is no result. "busy" says what is going on. "failed" is why there is no
 * prediction although all stats are set. "reason" is what is still missing.
 */
export default function EmptySlide({ slide, busy, failed, reason, onGoToStats }) {
  if (busy) {
    return (
      <div className="empty">
        <h1>{busy}</h1>
        <div className="shapes" aria-hidden="true"><i /><i /><i /></div>
      </div>
    );
  }
  return (
    <div className="empty">
      <h1>{failed ? EMPTY.noPrediction : slide.emptyTitle}</h1>
      <p className="say">{failed ?? slide.emptyText}</p>
      {!failed && reason && <p className="quiet">{reason}</p>}
      {onGoToStats && <button className="main" onClick={onGoToStats}>{BUTTONS.toStats}</button>}
    </div>
  );
}
