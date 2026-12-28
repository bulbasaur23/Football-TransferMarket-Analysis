// A stand-in for the backend: answers each address with what the test wants.
import { vi } from "vitest";
import options from "./options.json";

export const PLAYERS = [
  { id: 1, name: "Bukayo Saka", search_name: "bukayo saka", clubs: ["Arsenal"], birth_year: 2001, position: "winger" },
];

export const json = (body, status = 200) => () => Promise.resolve(new Response(JSON.stringify(body), { status }));
export const failure = (status, code, message, fields = {}) => json({ error: { code, message, fields } }, status);
export const refused = () => Promise.reject(new TypeError("Failed to fetch"));
// What Vite answers when nothing runs at the backend's address
export const nothingThere = () => Promise.resolve(new Response("", { status: 502 }));

export function useBackend(answers = {}) {
  const all = { "/api/options": json(options), "/api/players": json(PLAYERS), ...answers };
  const fetch = vi.fn((address) => all[address]());
  vi.stubGlobal("fetch", fetch);
  return Object.assign(fetch, { change: (changes) => Object.assign(all, changes) });
}
