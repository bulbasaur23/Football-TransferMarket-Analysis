// Finding players by name, and giving each one a place on the pitch

const LETTERS = { ø: "o", đ: "d", ð: "d", ł: "l", ı: "i", ß: "ss", æ: "ae", þ: "th", "'": "", "’": "", "-": " " };

/** Write a name without capitals, accents, apostrophes and hyphens, exactly as the backend's clean_name does. */
export function cleanName(name) {
  return name
    .toLowerCase()
    .replace(/[øđðłıßæþ'’-]/g, (letter) => LETTERS[letter])
    .normalize("NFKD") // splits é into e and its accent
    .replace(/\p{M}/gu, "") // and this removes the accent
    .trim()
    .replace(/\s+/g, " ");
}

/** Return the name in a text without the spaces around it, or "" if there is no letter or number in it. */
export const nameIn = (text) => (/[\p{L}\p{N}]/u.test(text) ? text.trim() : "");

/** Return the players whose name contains the text. Names with a word that starts with it come first. */
export function findPlayers(players, text) {
  const wanted = cleanName(text);
  if (!wanted) return [];
  const found = players.filter((player) => player.search_name.includes(wanted));
  const starts = (player) => ` ${player.search_name}`.includes(` ${wanted}`);
  return [...found.filter(starts), ...found.filter((player) => !starts(player))];
}

// The pitch is 105 by 68 metres and the attack goes to the right.
// Each area: middle x, middle y, spread in x, spread in y
const AREAS = {
  centre_back: [[21, 34, 6.5, 10]],
  full_back: [[32, 8, 11, 4.5], [32, 60, 11, 4.5]],
  midfielder: [[49, 34, 9, 10.5]],
  winger: [[74, 13, 11, 7], [74, 55, 11, 7]],
  striker: [[89, 34, 6.5, 9]],
};
const TRIES = 8;

/**
 * Return a place { x, y } for each player. Only the area says something, the exact spot is random.
 * Of a few random spots, the one farthest from all other players is used, so the dots don't cover each other.
 */
export function placeOnPitch(players) {
  const random = repeatableRandom();
  const places = [];
  for (const { position } of players) {
    const areas = AREAS[position];
    const area = areas[Math.floor(random() * areas.length)];
    let best = { x: area[0], y: area[1] };
    let farthest = -1;
    for (let i = 0; i < TRIES; i++) {
      const [x, y] = nearMiddle(area, random);
      if (x < 1.5 || x > 103.5 || y < 1.5 || y > 66.5) continue;
      const distance = distanceToNearest(places, x, y);
      if (distance > farthest) {
        farthest = distance;
        best = { x, y };
      }
    }
    places.push(best);
  }
  return places;
}

/** Most spots land near the middle of the area, fewer farther away (a normal distribution). */
function nearMiddle([x, y, spreadX, spreadY], random) {
  const length = Math.sqrt(-2 * Math.log(1 - random()));
  const angle = 2 * Math.PI * random();
  return [x + spreadX * length * Math.cos(angle), y + spreadY * length * Math.sin(angle)];
}

function distanceToNearest(places, x, y) {
  let nearest = Infinity;
  for (const place of places) nearest = Math.min(nearest, (place.x - x) ** 2 + (place.y - y) ** 2);
  return nearest;
}

/** Random numbers from 0 to 1 that are the same on every visit, so the dots don't move. */
function repeatableRandom() {
  let state = 7;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}
