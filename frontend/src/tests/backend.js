// A stand-in for the backend: answers each address with what the test wants.
import { vi } from "vitest";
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
export const refused = () => Promise.reject(new TypeError("Failed to fetch"));
// What Vite answers when nothing runs at the backend's address
export const nothingThere = () => Promise.resolve(new Response("", { status: 502 }));

export function useBackend(answers = {}) {
  const all = { "/api/options": json(options), "/api/players": json(PLAYERS), "/api/players/3": json(SAKA), ...answers };
  const fetch = vi.fn((address) => all[address]());
  vi.stubGlobal("fetch", fetch);
  return Object.assign(fetch, { change: (changes) => Object.assign(all, changes) });
}
