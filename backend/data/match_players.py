"""Find the Transfermarkt ID of each player in the stats table.

The two sources share no ID. Clubs are matched first. Each player is then compared
only with the squad of their own club in the same year, which keeps namesakes apart.
A player without one clear answer is left without an ID. Nobody is guessed.
"""

import unicodedata
from pathlib import Path

import pandas as pd

NICKNAMES_FILE = Path(__file__).with_name("nicknames.csv")
MAX_MINUTES_APART = 60

# Letters that are not a plain letter plus an accent, so removing accents misses them.
SPECIAL_LETTERS = str.maketrans({
    "ø": "o", "đ": "d", "ð": "d", "ł": "l", "ı": "i", "ß": "ss", "æ": "ae", "þ": "th",
    "'": None, "’": None, "-": " ",
})

STATS_ROW = ["row"]
SQUAD_PLAYER = ["year_ending", "club_id", "player_id"]


def load_nicknames(file=NICKNAMES_FILE):
    """Read the players whose two names are too different to match. Checked by hand."""
    return pd.read_csv(file)


def match_players(stats, squads, nicknames):
    """Return the stats table with club_id, player_id and the kind of match added.

    Give it all the seasons at once, because every nickname in the list must be used.
    """
    table = stats.reset_index(drop=True)
    ours = table[["year_ending", "league", "club", "player", "birth_year", "minutes"]].reset_index(names="row")
    ours["name"] = ours["player"].map(clean_name)
    squads = squads.assign(tm_clean_name=squads["tm_name"].map(clean_name, na_action="ignore"))

    ours["club_id"] = match_clubs(ours, squads)
    table["club_id"] = ours["club_id"]
    table["player_id"] = pd.Series(pd.NA, index=table.index, dtype="Int64")
    table["match"] = pd.Series(pd.NA, index=table.index, dtype="str")

    # Put each stats row next to every player in that club's squad, then keep the true pairs.
    pairs = ours.merge(squads.drop(columns="league"), on=["year_ending", "club_id"])
    pairs["in_nickname_list"] = is_in(pairs, nicknames, ["player", "birth_year", "player_id"])
    for kind, is_match in [("exact", is_exact), ("nickname", is_nickname), ("careful", is_careful)]:
        found = pairs[is_match(pairs)]
        # Two answers for one row, or two rows for one squad player, is not a clear answer.
        found = found[~found.duplicated(STATS_ROW, keep=False) & ~found.duplicated(SQUAD_PLAYER, keep=False)]
        table.loc[found["row"], "player_id"] = found["player_id"].to_numpy()
        table.loc[found["row"], "match"] = kind
        # A matched row or squad player cannot be matched again in the next step.
        pairs = pairs[~is_in(pairs, found, STATS_ROW) & ~is_in(pairs, found, SQUAD_PLAYER)]

    unused = ~nicknames["player_id"].isin(table.loc[table["match"] == "nickname", "player_id"])
    if unused.any():
        raise ValueError(f"Nicknames that match nobody: {nicknames.loc[unused, 'player'].tolist()}")
    return table


def clean_name(name):
    """Remove capitals, accents, apostrophes, hyphens and extra spaces."""
    letters = unicodedata.normalize("NFKD", name.lower().translate(SPECIAL_LETTERS))
    return " ".join("".join(c for c in letters if not unicodedata.combining(c)).split())


def match_clubs(ours, squads):
    """Return the club_id of each row: the club that shares the most players that year."""
    theirs = squads.dropna(subset=["tm_clean_name", "tm_birth_year"])
    shared = ours.merge(theirs, left_on=["year_ending", "league", "name", "birth_year"],
                        right_on=["year_ending", "league", "tm_clean_name", "tm_birth_year"])
    partners = {}
    for key, club_ids in shared.groupby(["year_ending", "club"])["club_id"]:
        counts = club_ids.value_counts()
        # The best club must share more than twice as many players as the next one.
        if len(counts) == 1 or counts.iloc[0] > 2 * counts.iloc[1]:
            partners[key] = counts.index[0]

    keys = pd.Series(list(zip(ours["year_ending"], ours["club"])))
    unclear = set(keys) - set(partners)
    if unclear:
        raise ValueError(f"No clear Transfermarkt club for {[(club, year) for year, club in sorted(unclear)]}")
    found = pd.DataFrame([(year, club, club_id) for (year, club), club_id in partners.items()],
                         columns=["year", "club", "club_id"])
    shared_partner = found[found.duplicated(["year", "club_id"], keep=False)]
    if len(shared_partner) > 0:
        raise ValueError(f"Clubs with the same Transfermarkt club: {shared_partner['club'].tolist()}")
    return keys.map(partners)


def is_exact(pairs):
    """Same name and same birth year."""
    return same_name(pairs) & years_apart(pairs).eq(0).fillna(False)


def is_nickname(pairs):
    """The pair is in the list checked by hand."""
    return pairs["in_nickname_list"]


def is_careful(pairs):
    """Nearly the same minutes, and either the same name or a shared name word and a close birth year."""
    close_minutes = (pairs["minutes"] - pairs["tm_minutes"]).abs().le(MAX_MINUTES_APART).fillna(False)
    close_year = years_apart(pairs).le(1).fillna(False)
    return close_minutes & (same_name(pairs) | (close_year & share_a_word(pairs)))


def same_name(pairs):
    return pairs["name"] == pairs["tm_clean_name"]


def years_apart(pairs):
    return (pairs["birth_year"] - pairs["tm_birth_year"]).abs()


def share_a_word(pairs):
    """Words of one or two letters, such as "de", say too little and do not count."""
    def long_words(name):
        return {word for word in name.split() if len(word) > 2}
    names = zip(pairs["name"], pairs["tm_clean_name"].fillna(""))
    return pd.Series([bool(long_words(one) & long_words(other)) for one, other in names],
                     index=pairs.index, dtype=bool)


def is_in(pairs, other, columns):
    """True for each pair whose values in these columns also appear in the other table."""
    return pairs.set_index(columns).index.isin(other.set_index(columns).index)
