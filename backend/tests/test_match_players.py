"""Tests for matching stats rows to Transfermarkt players."""

import pandas as pd
import pytest

from backend.data.load_stats import NEW_FILE, OLD_FILE, load_stats
from backend.data.load_transfermarkt import TRANSFERMARKT_FILE, load_squads
from backend.data.match_players import clean_name, load_nicknames, match_players

NO_NICKNAMES = pd.DataFrame({"player": [], "birth_year": [], "player_id": []})


def stats(*players, club="Reds", year=2024):
    """Each player is (name, birth year, minutes)."""
    return pd.DataFrame(
        [(year, "la_liga", club, *player) for player in players],
        columns=["year_ending", "league", "club", "player", "birth_year", "minutes"],
    ).astype({"birth_year": "Int64", "minutes": "Int64"})


def squad(*players, club_id=10, year=2024):
    """Each player is (player_id, name, birth year, minutes)."""
    return pd.DataFrame(
        [(year, "la_liga", club_id, f"Club {club_id}", *player) for player in players],
        columns=["year_ending", "league", "club_id", "tm_club", "player_id", "tm_name", "tm_birth_year", "tm_minutes"],
    ).astype({"tm_birth_year": "Int64", "tm_minutes": "Int64"})


# Two easy players in every small example, so that the club can be recognised.
EASY_STATS = [("Easy One", 1990, 3000), ("Easy Two", 1991, 2900)]
EASY_SQUAD = [(1, "Easy One", 1990, 3000), (2, "Easy Two", 1991, 2900)]


def result_for(player, candidates, nicknames=NO_NICKNAMES):
    """Match one stats player against some squad players. Return (player_id, method)."""
    table = match_players(stats(*EASY_STATS, player), squad(*EASY_SQUAD, *candidates), nicknames)
    row = table[table["player"] == player[0]].iloc[0]
    return (None if pd.isna(row["player_id"]) else row["player_id"],
            None if pd.isna(row["match"]) else row["match"])


# Names


@pytest.mark.parametrize("one, other", [
    ("Martin Ødegaard", "Martin Odegaard"), ("Łukasz Fabiański", "Lukasz Fabianski"),
    ("Đorđe Petrović", "Dorde Petrovic"), ("Barış Yılmaz", "Baris Yilmaz"), ("Groß", "Gross"),
    ("N'Golo Kanté", "N’Golo Kante"), ("Hwang Hee-chan", "Hwang Hee Chan"), ("Sverrir Ingi Ingason ", "Sverrir  Ingi Ingason"),
    ("Rúnar Sigurgeirsson", "Runar Sigurgeirsson"), ("Mikael Æbelø", "Mikael Aebelo"), ("Þór", "Thor"), ("Davíð", "David"),
])
def test_two_spellings_of_one_name_become_the_same(one, other):
    assert clean_name(one) == clean_name(other)


def test_different_names_stay_different():
    assert clean_name("Hugo Sotelo") != clean_name("Hugo Álvarez")


# Clubs


def test_club_is_the_one_that_shares_the_most_players():
    both = pd.concat([squad(*EASY_SQUAD, (3, "Third", 1992, 100)), squad((4, "Easy One", 1990, 50), club_id=20)])
    table = match_players(stats(*EASY_STATS, ("Third", 1992, 100)), both, NO_NICKNAMES)
    assert table["club_id"].tolist() == [10, 10, 10]


def test_club_that_shares_nobody_is_an_error():
    with pytest.raises(ValueError, match="Reds.*2024"):
        match_players(stats(("Stranger", 1990, 900)), squad(*EASY_SQUAD), NO_NICKNAMES)


def test_club_with_two_equally_good_partners_is_an_error():
    both = pd.concat([squad(*EASY_SQUAD), squad((3, "Easy One", 1990, 1), (4, "Easy Two", 1991, 1), club_id=20)])
    with pytest.raises(ValueError, match="Reds.*2024"):
        match_players(stats(*EASY_STATS), both, NO_NICKNAMES)


def test_club_that_shares_only_slightly_more_players_is_an_error():
    names = [("Easy One", 1990, 1), ("Easy Two", 1991, 1), ("Easy Three", 1992, 1)]
    three = squad(*[(number, *name) for number, name in enumerate(names)])
    two = squad(*[(number + 10, *name) for number, name in enumerate(names[:2])], club_id=20)
    with pytest.raises(ValueError, match="Reds.*2024"):
        match_players(stats(*names), pd.concat([three, two]), NO_NICKNAMES)


def test_two_clubs_with_the_same_partner_are_an_error():
    both = pd.concat([stats(*EASY_STATS), stats(*EASY_STATS, club="Blues")])
    with pytest.raises(ValueError, match="Blues.*Reds"):
        match_players(both, squad(*EASY_SQUAD), NO_NICKNAMES)


# Exact matches


def test_same_name_and_birth_year_is_an_exact_match():
    # The minutes disagree, because Transfermarkt sometimes misses matches.
    assert result_for(("Júlio", 2000, 2000), [(7, "Julio", 2000, 500)]) == (7, "exact")


def test_exact_match_does_not_need_transfermarkt_minutes():
    assert result_for(("Karim", 1987, 2894), [(7, "Karim", 1987, None)]) == (7, "exact")


def test_namesakes_at_different_clubs_get_their_own_ids():
    rows = pd.concat([stats(*EASY_STATS, ("Vitinha", 2000, 2119)),
                      stats(("Blue One", 1993, 100), ("Blue Two", 1994, 90), ("Vitinha", 2000, 2226), club="Blues")])
    squads = pd.concat([squad(*EASY_SQUAD, (5, "Vitinha", 2000, 2121)),
                        squad((3, "Blue One", 1993, 100), (4, "Blue Two", 1994, 90), (6, "Vitinha", 2000, 2242), club_id=20)])
    table = match_players(rows, squads, NO_NICKNAMES)
    found = table[table["player"] == "Vitinha"].set_index("club")["player_id"]
    assert found.to_dict() == {"Reds": 5, "Blues": 6}


def test_two_exact_candidates_are_not_guessed():
    assert result_for(("Juan", 2000, 900), [(7, "Juan", 2000, 10), (8, "Juan", 2000, 20)]) == (None, None)


# Careful matches


@pytest.mark.parametrize("name, birth_year, minutes", [
    ("Javi Guerra", 2003, 2070),    # a shared surname
    ("Javi Guerra", 2004, 2061),    # birth year one out
    ("Javier Guerra", 1999, 2061),  # full name the same, birth year wrong in one source
    ("Javier Guerra", None, 2061),  # full name the same, birth year missing
    ("Javi Guerra", 2003, 2121),    # exactly 60 minutes apart
    ("Javier Paz", 2003, 2061),     # a shared first name
])
def test_careful_match(name, birth_year, minutes):
    assert result_for(("Javier Guerra", 2003, 2061), [(7, name, birth_year, minutes)]) == (7, "careful")


@pytest.mark.parametrize("name, birth_year, minutes", [
    ("Javi Guerra", 2003, 2122),    # 61 minutes apart
    ("Javi Guerra", 2005, 2061),    # birth year two out and the name differs
    ("Javi Guerra", None, 2061),    # birth year unknown and the name differs
    ("Javi Guerra", 2003, None),    # minutes unknown
    ("Diego López", 2003, 2061),    # no shared word
])
def test_too_little_evidence_is_not_a_match(name, birth_year, minutes):
    assert result_for(("Javier Guerra", 2003, 2061), [(7, name, birth_year, minutes)]) == (None, None)


def test_short_words_such_as_de_do_not_count_as_a_shared_name():
    assert result_for(("Luuk de Jong", 1990, 900), [(7, "Kevin de Bruyne", 1990, 900)]) == (None, None)


def test_a_shared_word_of_three_letters_counts():
    assert result_for(("Lee Kang-in", 2001, 900), [(7, "Lee Kangin", 2001, 900)]) == (7, "careful")


def test_two_careful_candidates_are_not_guessed():
    candidates = [(7, "Hugo Sotelo", 2003, 1338), (8, "Hugo Alvarez", 2003, 1340)]
    assert result_for(("Hugo", 2003, 1339), candidates) == (None, None)


def test_one_squad_player_is_not_given_to_two_stats_rows():
    rows = stats(*EASY_STATS, ("Hugo A", 2003, 1000), ("Hugo B", 2003, 1010))
    table = match_players(rows, squad(*EASY_SQUAD, (7, "Hugo", 2003, 1005)), NO_NICKNAMES)
    assert table["player_id"].isna().sum() == 2


def test_squad_player_with_an_exact_match_is_not_used_again():
    rows = stats(*EASY_STATS, ("Hugo Sotelo", 2003, 1338), ("Hugo Unknown", 2003, 1340))
    table = match_players(rows, squad(*EASY_SQUAD, (7, "Hugo Sotelo", 2003, 1338)), NO_NICKNAMES)
    assert table["match"].tolist()[:3] == ["exact"] * 3
    assert pd.isna(table["player_id"].iloc[3])


def test_stats_row_with_an_exact_match_is_not_changed_by_a_careful_one():
    candidates = [(7, "Hugo Sotelo", 2003, 500), (8, "Hugo Alvarez", 2003, 1340)]
    assert result_for(("Hugo Sotelo", 2003, 1338), candidates) == (7, "exact")


# Nicknames

CHICHARITO = pd.DataFrame({"player": ["Javier Hernández"], "birth_year": [1988], "player_id": [7]})


def test_nickname_from_the_list_is_matched():
    found = result_for(("Javier Hernández", 1988, 1548), [(7, "Chicharito", 1988, 1543)], CHICHARITO)
    assert found == (7, "nickname")


def test_nickname_list_comes_before_a_careful_match():
    candidates = [(7, "Chicharito", 1988, 1543), (8, "Javier Suárez", 1988, 1550)]
    assert result_for(("Javier Hernández", 1988, 1548), candidates, CHICHARITO) == (7, "nickname")


def test_nickname_is_used_only_where_that_player_is_in_the_squad():
    rows = pd.concat([stats(*EASY_STATS, ("Javier Hernández", 1988, 1548)),
                      stats(("Blue One", 1993, 100), ("Javier Hernández", 1988, 900), club="Blues")])
    squads = pd.concat([squad(*EASY_SQUAD, (7, "Chicharito", 1988, 1543)), squad((3, "Blue One", 1993, 100), club_id=20)])
    table = match_players(rows, squads, CHICHARITO).set_index(["club", "player"])
    assert table.loc[("Reds", "Javier Hernández"), "player_id"] == 7
    assert pd.isna(table.loc[("Blues", "Javier Hernández"), "player_id"])


def test_nickname_that_matches_nobody_is_an_error():
    with pytest.raises(ValueError, match="Javier Hernández"):
        match_players(stats(*EASY_STATS), squad(*EASY_SQUAD), CHICHARITO)


# The whole table


def test_rows_and_their_order_are_kept():
    rows = stats(("Easy Two", 1991, 2900), ("Stranger", 1999, 900), ("Easy One", 1990, 3000))
    table = match_players(rows, squad(*EASY_SQUAD), NO_NICKNAMES)
    pd.testing.assert_frame_equal(table[rows.columns], rows)
    assert table["match"].isna().tolist() == [False, True, False]


# The real files

needs_real_files = pytest.mark.skipif(
    not (OLD_FILE.exists() and NEW_FILE.exists() and TRANSFERMARKT_FILE.exists()), reason="raw data files are not here")


@pytest.fixture(scope="module")
def real():
    return match_players(load_stats()[0], load_squads(), load_nicknames())


@needs_real_files
@pytest.mark.parametrize("player, year, clubs", [
    ("Vitinha", 2026, {"Genoa": 586853, "Paris Saint-Germain": 487469}),
    ("Guilherme", 2018, {"Benevento": 139607, "La Coruña": 115382}),
    ("Karim Benzema", 2021, {"Real Madrid": 18922}),
    ("Javier Hernández", 2018, {"West Ham": 50935}),
])
def test_real_players_get_the_right_ids(real, player, year, clubs):
    rows = real[(real["player"] == player) & (real["year_ending"] == year)]
    assert dict(zip(rows["club"], rows["player_id"])) == clubs


@needs_real_files
def test_real_nickname_list_has_the_right_transfermarkt_names():
    listed = load_nicknames()
    names = load_squads().drop_duplicates("player_id").set_index("player_id")["tm_name"]
    assert names.loc[listed["player_id"]].tolist() == listed["transfermarkt_name"].tolist()


@needs_real_files
def test_real_player_is_never_used_twice_at_one_club(real):
    matched = real.dropna(subset=["player_id"])
    assert not matched.duplicated(["year_ending", "club_id", "player_id"]).any()


@needs_real_files
def test_real_regular_players_are_nearly_all_matched(real):
    regular = real[real["minutes"] >= 900]
    matched = regular.groupby("year_ending")["player_id"].apply(lambda ids: ids.notna().mean())
    assert (matched >= 0.995).all()
