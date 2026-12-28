// Ask the backend for a prediction whenever the stats change, and know whether an answer still fits.
import { useEffect, useState } from "react";
import { predict } from "./api.js";
import { nameIn } from "./players.js";
import { ALL_INPUTS } from "./text.js";

const PAUSE = 200; // milliseconds without a change before the backend is asked, so that dragging doesn't flood it

/**
 * The prediction for the stats on the page. "complete": all inputs are set. "ready": they also fit together.
 * In the answer:
 * - "result" is the last { question, answer, player }, also an old one, or null. It goes as soon as another player
 *   is chosen, because that player may stand in the old list of similar players with their real market value.
 * - "current" is true only if it was made for exactly these stats and this player. Only then there may be a label.
 * - "waiting" is true while an answer is on its way
 * - "error" is why there is no answer to this question
 * - "trouble" is the last error, until an answer arrives. So a notice about it doesn't come and go with every change.
 */
export function usePrediction(stats, complete, ready) {
  const [last, setLast] = useState(null);
  const [failure, setFailure] = useState(null);

  const { inputs, player } = stats;
  const playerId = player?.id ?? null;
  const name = playerId ? null : nameIn(stats.name) || null; // the backend only looks whether there is a name
  const question = { inputs, playerId, hasName: Boolean(name) };
  const current = ready && isSame(last?.question, question);
  const failed = ready && isSame(failure?.question, question);
  const chosenId = stats.loading?.id ?? playerId; // the newest choice, also while the stats are on their way
  const isOther = chosenId !== null && chosenId !== last?.question.playerId;

  useEffect(() => {
    const isReplaced = playerId !== null && last?.question.playerId !== playerId; // the other player has loaded
    if (!complete || isReplaced) setLast(null); // so an edited name can't bring the old result back
    if (!complete || current) setFailure(null);
    else if (!failed) setFailure((before) => before && { error: before.error }); // the same question may be asked again later
    if (!ready || current || failed) return;

    let wanted = true; // an answer to an older question changes nothing
    const timer = setTimeout(async () => {
      try {
        const answer = await predict(inputs, playerId, name);
        if (wanted) setLast({ question, answer, player });
      } catch (error) {
        if (wanted) setFailure({ question, error });
      }
    }, PAUSE);
    return () => {
      wanted = false;
      clearTimeout(timer);
    };
  }, [complete, ready, current, failed, inputs, playerId, question.hasName]);

  return {
    result: complete && !isOther ? last : null,
    current,
    waiting: Boolean(stats.loading) || (ready && !current && !failed),
    error: failed ? failure.error : null,
    trouble: complete && !current && failure ? failure.error : null,
    retry: () => setFailure(null),
  };
}

const isSame = (a, b) =>
  Boolean(a) && a.playerId === b.playerId && a.hasName === b.hasName && ALL_INPUTS.every((key) => a.inputs[key] === b.inputs[key]);

/** The first input that the backend refused, as { key, text }. Null if the error is about something else. */
export function refusedInput(error) {
  const key = error?.code === "validation_error" && ALL_INPUTS.find((input) => error.fields?.[input]);
  return key ? { key, text: error.fields[key] } : null;
}
