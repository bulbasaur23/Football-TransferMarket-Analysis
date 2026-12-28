// The connection to the Python backend. Every problem arrives as a BackendError with one of its codes.

/** In milliseconds. The free host is slow when several people use the website at once. */
export const longestWait = (online) => (online ? 30_000 : 10_000);
const LONGEST_WAIT = longestWait(import.meta.env.PROD); // only the online website is a built one

export class BackendError extends Error {
  constructor(code, message, fields = {}) {
    super(message);
    this.code = code;
    this.fields = fields;
  }
}

export const getOptions = () => ask("/options");
export const getPlayers = () => ask("/players");
export const getPlayer = (id) => ask(`/players/${id}`);

/** Send the chosen player's id also after stats are changed, so that they are left out of the similar players. */
export const predict = (inputs, playerId = null, playerName = null) =>
  ask("/predict", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ inputs, player_id: playerId, player_name: playerName }),
  });

async function ask(path, request) {
  let response, answer;
  try {
    response = await fetch(`/api${path}`, { ...request, signal: AbortSignal.timeout(LONGEST_WAIT) });
    answer = await response.json();
  } catch {
    throw backendOff();
  }
  if (response.ok) return answer;
  if (!answer?.error?.code) throw backendOff(); // our backend always sends a code, so something else answered
  throw new BackendError(answer.error.code, answer.error.message, answer.error.fields);
}

const backendOff = () => new BackendError("backend_off", "The backend did not answer.");
