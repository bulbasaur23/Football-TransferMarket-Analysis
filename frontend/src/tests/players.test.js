import { expect, test } from "vitest";
import { cleanName, findPlayers, placeOnPitch } from "../players.js";
import { PLAYERS } from "./backend.js";

test.each([
  ["  Kylian  MBAPPÉ ", "kylian mbappe"], ["Ødegaard", "odegaard"], ["N'Golo", "ngolo"], ["Wan-Bissaka", "wan bissaka"],
  ["Groß", "gross"], ["Łukasz", "lukasz"], ["Yıldız", "yildiz"], ["Đorđe", "dorde"], ["Guðmundsson", "gudmundsson"], ["", ""],
])("%s is searched as %s", (typed, cleaned) => expect(cleanName(typed)).toBe(cleaned));

test("names are found without accents or capitals", () => {
  expect(findPlayers(PLAYERS, "ANDRÉ").map((player) => player.name)).toEqual(["André Silva"]);
  expect(findPlayers(PLAYERS, "zz")).toEqual([]);
  expect(findPlayers(PLAYERS, "  ")).toEqual([]);
});

test("names that have a word starting with the text come first", () => {
  expect(findPlayers(PLAYERS, "a").map((player) => player.name)[0]).toBe("André Silva");
  expect(findPlayers(PLAYERS, "er").map((player) => player.name)).toEqual(["Bernardo Silva", "Cole Palmer", "Silvan Widmer"]);
  expect(findPlayers(PLAYERS, "wid").map((player) => player.name)).toEqual(["Silvan Widmer"]);
  expect(findPlayers([...PLAYERS, { search_name: "son heung min" }, { search_name: "alison b" }].reverse(), "son")[0].search_name).toBe("son heung min");
});

test("every player gets a place on the pitch, always the same one", () => {
  const many = Array.from({ length: 300 }, (_, i) => ({ id: i, position: ["centre_back", "full_back", "midfielder", "winger", "striker"][i % 5] }));
  const places = placeOnPitch(many);
  expect(places).toEqual(placeOnPitch(many));
  expect(places).toHaveLength(300);
  for (const { x, y } of places) expect(x > 0 && x < 105 && y > 0 && y < 68).toBe(true);
  const middle = (position) => {
    const xs = places.filter((_, i) => many[i].position === position).map((place) => place.x);
    return xs.reduce((sum, x) => sum + x) / xs.length;
  };
  expect(middle("centre_back")).toBeLessThan(middle("midfielder"));
  expect(middle("midfielder")).toBeLessThan(middle("winger"));
  expect(middle("winger")).toBeLessThan(middle("striker"));

  const fromCentre = (position) => {
    const distances = places.filter((_, i) => many[i].position === position).map((place) => Math.abs(place.y - 34));
    return distances.reduce((sum, distance) => sum + distance) / distances.length;
  };
  expect(fromCentre("striker")).toBeLessThan(fromCentre("winger"));
  expect(fromCentre("centre_back")).toBeLessThan(fromCentre("full_back"));
});
