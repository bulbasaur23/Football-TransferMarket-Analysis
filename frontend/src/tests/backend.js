// A stand-in for the backend: answers each address with what the test wants.
import { fireEvent, screen } from "@testing-library/react";
import { vi } from "vitest";
import { GROUPS, INPUT_NAMES } from "../text.js";
import options from "./options.json";

const player = (id, name, search_name, club, birth_year, position) =>
  ({ id, name, search_name, clubs: [club], birth_year, position });
export const PLAYERS = [
  player(1, "André Silva", "andre silva", "Elche", 1995, "striker"),
  player(2, "Bernardo Silva", "bernardo silva", "Manchester City", 1994, "winger"),
  player(3, "Bukayo Saka", "bukayo saka", "Arsenal", 2001, "winger"),
  player(4, "Cole Palmer", "cole palmer", "Chelsea", 2002, "winger"),
  player(5, "Silvan Widmer", "silvan widmer", "Mainz 05", 1993, "winger"),
];
export const SAKA = {
  id: 3, name: "Bukayo Saka", clubs: ["Arsenal"], period: "Year to June 2026",
  inputs: {
    position: "winger", league: "premier_league", age: 24, previous_value_eur: 150000000, mid_season_value_eur: 130000000,
    matches: 31, starts: 26, minutes: 2210, team_points_per_match: 2.26, goals_per_90: 0.28, assists_per_90: 0.2,
    shots_per_90: 2.81, shots_on_target_per_90: 1.09, crosses_per_90: 4.94, fouls_won_per_90: 1.34,
    interceptions_per_90: 0.41, tackles_won_per_90: 0.86,
  },
};

export const json = (body, status = 200) => () => Promise.resolve(new Response(JSON.stringify(body), { status }));
export const failure = (status, code, message, fields = {}) => json({ error: { code, message, fields } }, status);
export const noAnswer = () => new Promise(() => {});
export const refused = () => Promise.reject(new TypeError("Failed to fetch"));
// What Vite answers when nothing runs at the backend's address
export const nothingThere = () => Promise.resolve(new Response("", { status: 502 }));

const STYLE = ["goals", "assists", "shots", "shots_on_target", "crosses", "fouls_won", "interceptions", "tackles_won"].map((stat) => `${stat}_per_90`);
const ranks = (percentiles, values) => STYLE.map((key, index) => ({ key, value: values[index], percentile: percentiles[index] }));

/** A prediction in the backend's shape. The numbers of the similar players are invented. */
export const PREDICTION = {
  predicted_value_eur: 134303881,
  fair_range_eur: { low: 113449841, high: 153584171 },
  comparison: {
    status: "labelled", label: "undervalued", recorded_value_eur: 110000000, recorded_date: "2026-06-03",
    gap_eur: -24303881, gap_percent: -18.1,
  },
  group: { size: 255, description: "More shots on target and shots than the average winger", near_edge: false },
  similar_players: [
    ["Cole Palmer", 4, "Chelsea", 24, "premier_league", 90000000, 0.8], ["Bernardo Silva", 2, "Manchester City", 31, "premier_league", 27000000, 1.1],
    ["Silvan Widmer", 5, "Mainz 05", 33, "bundesliga", 900000, 1.3], ["Test Winger", 11, "Lens", 22, "ligue_1", 8000000, 1.4],
    ["Other Winger", 12, "Getafe", 28, "la_liga", 5000000, 1.5],
  ].map(([name, id, club, age, league, eur, distance]) => ({
    id, name, clubs: [club], age, league, distance, recorded_value: { eur, date: "2026-05-29" },
    stats: ranks([79, 60, 90, 74, 86, id, 83, 20], [0.29, 0.18, 2.74, 0.82, 5.41, 1.57, 0.87, 0.58]),
  })),
  style_profile: { pool_size: 417, stats: ranks([77, 71, 92, 91, 82, 88, 62, 39], [0.28, 0.2, 2.88, 1.09, 4.94, 2.19, 0.65, 0.77]) },
  drivers: [
    ["age", 5502725], ["league", -705334], ["earlier_values", 111107794], ["team_points", 14105395],
    ["playing_time", 6630743], ["attacking", 5895510], ["defending", 0],
  ].map(([key, effect_eur]) => ({ key, typical_prediction_eur: 134303881 - effect_eur, effect_eur })),
  warnings: [],
};
export const withStatus = (status, changes = {}) => ({ ...PREDICTION, comparison: { status }, ...changes });
export const questions = (fetch) =>
  fetch.mock.calls.filter(([address]) => address === "/api/predict").map(([, request]) => JSON.parse(request.body));

/** Like the real backend: only real stats of a known player get a label. */
function answerPrediction(request) {
  const { player_id, player_name, inputs } = JSON.parse(request.body);
  if (!player_id) return json(withStatus(player_name?.trim() ? "unknown_name" : "no_name"))();
  const real = Object.keys(SAKA.inputs).every((key) => inputs[key] === SAKA.inputs[key]);
  return json(real ? PREDICTION : withStatus("hypothetical", { predicted_value_eur: 141800000 }))();
}

export function useBackend(answers = {}) {
  const all = {
    "/api/options": json(options), "/api/players": json(PLAYERS), "/api/players/3": json(SAKA),
    "/api/predict": answerPrediction, ...answers,
  };
  const fetch = vi.fn((address, request) => all[address](request));
  vi.stubGlobal("fetch", fetch);
  return Object.assign(fetch, { change: (changes) => Object.assign(all, changes) });
}

/** Find the control of an input. The Stats slide shows one group at a time, so its group may have to be opened. */
export function inForm(role, name) {
  if (!screen.queryByRole(role, { name })) {
    const group = GROUPS.find(({ inputs }) => inputs.some((key) => INPUT_NAMES[key] === name));
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${group.title}`) }));
  }
  return screen.getByRole(role, { name });
}
