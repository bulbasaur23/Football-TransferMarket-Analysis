"""Tests for the stats loader. Most use tiny made-up files; the last group uses the real ones."""

import csv

import pandas as pd
import pytest

from backend.data.load_stats import NEW_FILE, OLD_FILE, load_stats

OLD_ROW = {
    "league": "ENG-Premier League", "season": "2324", "team": "Old Club", "player": "Old Player",
    "nation_": "BRA", "pos_": "FW", "born_": "1998", "Playing Time_MP": "12",
    "Playing Time_Starts": "10", "Playing Time_Min": "900", "Team Success_PPM": "1,5",
    "Performance_Gls": "3", "Performance_Ast": "2", "Standard_Sh": "20", "Standard_SoT": "8",
    "Performance_Crs": "10", "Performance_Fld": "11", "Performance_Int": "12",
    "Performance_TklW": "13", "Performance_PK": "0", "Performance_PKatt": "0",
    "Performance_CrdY": "6", "Performance_CrdR": "1",
}
NEW_ROW = {
    "Rk": "1", "Player": "New Player", "Nation": "es ESP", "Pos": "MF", "Squad": "New Club", "Comp": "es La Liga",
    "Born": "2001", "MP": "14", "Starts": "11", "Min": "1000", "PPM": "1.25", "Gls": "4", "Ast": "5", "Sh": "30", "SoT": "9",
    "Crs": "14", "Fld": "15", "Int": "16", "TklW": "17", "PK": "1", "PKatt": "2",
    "CrdY": "7", "CrdR": "2",
}


@pytest.fixture
def load(tmp_path):
    """Write two small stats files, then load them. Each row lists only what differs from the example."""

    def write_and_load(old=({},), new=({},), encoding="utf-8"):
        old_file, new_file = tmp_path / "old.csv", tmp_path / "new.csv"
        write_csv(old_file, OLD_ROW, old, ";", encoding)
        write_csv(new_file, NEW_ROW, new, ",", encoding)
        return load_stats(old_file, new_file)

    return write_and_load


def write_csv(path, example, rows, separator, encoding):
    with open(path, "w", newline="", encoding=encoding) as file:
        writer = csv.DictWriter(file, fieldnames=example, delimiter=separator)
        writer.writeheader()
        writer.writerows({**example, **row} for row in rows)


def only(table, player):
    rows = table[table["player"] == player]
    assert len(rows) == 1
    return rows.iloc[0]


# Reading the two formats


def test_both_files_become_one_table_with_the_same_columns(load):
    table, _ = load()
    assert only(table, "Old Player").to_dict() == {
        "year_ending": 2024, "league": "premier_league", "club": "Old Club", "player": "Old Player",
        "nation": "BRA", "birth_year": 1998, "source_position": "FW", "matches": 12, "starts": 10,
        "minutes": 900, "team_points_per_match": 1.5,
        "goals": 3, "assists": 2, "shots": 20, "shots_on_target": 8, "crosses": 10,
        "fouls_won": 11, "interceptions": 12, "tackles_won": 13,
        "yellow_cards": 6, "red_cards": 1,
    }
    assert only(table, "New Player").to_dict() == {
        "year_ending": 2026, "league": "la_liga", "club": "New Club", "player": "New Player",
        "nation": "ESP", "birth_year": 2001, "source_position": "MF", "matches": 14, "starts": 11,
        "minutes": 1000, "team_points_per_match": 1.25,
        "goals": 4, "assists": 5, "shots": 30, "shots_on_target": 9, "crosses": 14,
        "fouls_won": 15, "interceptions": 16, "tackles_won": 17,
        "yellow_cards": 7, "red_cards": 2,
    }


def test_hidden_marker_at_the_start_of_a_file_is_ignored(load):
    # Python's "utf-8-sig" writes the hidden marker (BOM). Today's files have none, and pandas
    # removes it. This test makes sure a newly downloaded file with one would still load.
    table, _ = load(encoding="utf-8-sig")
    assert only(table, "Old Player")["league"] == "premier_league"


def test_player_called_none_is_not_treated_as_blank(load):
    # pandas normally reads the word "None" as a blank cell.
    table, _ = load(old=[{"player": "None"}, {}])
    assert only(table, "None")["goals"] == 3


# Penalties


def test_old_file_gets_penalties_added_to_shots(load):
    table, _ = load(old=[{
        "Performance_Gls": "7", "Standard_Sh": "5", "Standard_SoT": "0",
        "Performance_PK": "7", "Performance_PKatt": "9",
    }])
    player = only(table, "Old Player")
    assert (player["shots"], player["shots_on_target"]) == (14, 7)


def test_new_file_already_includes_penalties(load):
    table, _ = load(new=[{"Sh": "30", "SoT": "9", "PK": "3", "PKatt": "4"}])
    player = only(table, "New Player")
    assert (player["shots"], player["shots_on_target"]) == (30, 9)


# Blank values


def test_blank_stat_stays_blank_and_does_not_become_zero(load):
    table, _ = load(new=[{"Crs": ""}, {"Player": "Other"}])
    assert pd.isna(only(table, "New Player")["crosses"])


def test_row_without_a_position_is_kept(load):
    table, _ = load(old=[{"pos_": ""}, {"player": "Other"}])
    assert pd.isna(only(table, "Old Player")["source_position"])


def test_row_without_a_nation_is_kept(load):
    table, _ = load(new=[{"Nation": ""}, {"Player": "Other"}])
    assert pd.isna(only(table, "New Player")["nation"])


def test_row_without_a_birth_year_is_kept(load):
    table, _ = load(new=[{"Born": ""}, {"Player": "Other"}])
    assert pd.isna(only(table, "New Player")["birth_year"])


def test_goalkeepers_are_removed(load):
    table, _ = load(old=[{}, {"player": "Old Keeper", "pos_": "GK"}],
                    new=[{}, {"Player": "New Keeper", "Pos": "GK"}])
    assert sorted(table["player"]) == ["New Player", "Old Player"]


# Repeated rows


def test_identical_copies_become_one_row(load):
    table, _ = load(old=[{}, {}, {}])
    assert only(table, "Old Player")["goals"] == 3


@pytest.mark.parametrize("copies", [
    [{"Performance_Crs": ""}, {"Performance_Crs": "10"}],
    [{"Performance_Crs": "10"}, {"Performance_Crs": ""}],
])
def test_blank_is_filled_from_another_copy(load, copies):
    table, _ = load(old=copies)
    assert only(table, "Old Player")["crosses"] == 10


def test_copies_that_disagree_are_an_error(load):
    with pytest.raises(ValueError, match="Old Player"):
        load(old=[{"Performance_Gls": "3"}, {"Performance_Gls": "4"}])


@pytest.mark.parametrize("difference", [
    {"season": "2425"}, {"team": "Other Club"}, {"born_": "1999"}, {"born_": ""},
])
def test_rows_for_another_season_club_or_birth_year_are_not_copies(load, difference):
    table, _ = load(old=[{}, {**difference, "Performance_Gls": "1"}])
    assert sorted(table.loc[table["player"] == "Old Player", "goals"]) == [1, 3]


# Problems that must stop the load


@pytest.mark.parametrize("old, new, column", [
    ({"Performance_Gls": "three"}, {}, "goals"),
    ({"Performance_Gls": "nan"}, {}, "goals"),
    ({"Performance_Gls": "2,5"}, {}, "goals"),
    ({"Performance_Gls": "-1"}, {}, "goals"),
    ({"Team Success_PPM": "inf"}, {}, "team_points_per_match"),
    ({}, {"PPM": "1,25"}, "team_points_per_match"),
])
def test_invalid_number_is_an_error_that_names_the_file_and_column(load, old, new, column):
    file_name = "old.csv" if old else "new.csv"
    with pytest.raises(ValueError, match=f"{file_name}.*{column}"):
        load(old=[{}, old], new=[{}, new])


def test_unknown_league_is_an_error(load):
    with pytest.raises(ValueError, match="new.csv.*pt Primeira Liga"):
        load(new=[{"Comp": "pt Primeira Liga"}])


@pytest.mark.parametrize("nation", ["Spain", "ESP, FRA", "es ESP fr FRA", "DR CON"])
def test_unexpected_nation_format_is_an_error(load, nation):
    with pytest.raises(ValueError, match=f"new.csv.*{nation}"):
        load(new=[{}, {"Nation": nation}])


def test_missing_column_is_an_error(load, tmp_path):
    load()
    text = (tmp_path / "new.csv").read_text(encoding="utf-8")
    (tmp_path / "new.csv").write_text(text.replace("TklW", "Renamed"), encoding="utf-8")
    with pytest.raises(ValueError, match="new.csv.*TklW"):
        load_stats(tmp_path / "old.csv", tmp_path / "new.csv")


def test_empty_column_is_an_error(load):
    # A website that stops publishing a stat may keep its column but leave it empty.
    with pytest.raises(ValueError, match="new.csv.*crosses"):
        load(new=[{"Crs": ""}, {"Crs": "", "Player": "Other"}])


@pytest.mark.parametrize("season", ["1617", "2526", ""])
def test_old_file_with_an_unexpected_season_is_an_error(load, season):
    # 2526 is the season in the other file, so those players would be counted twice.
    with pytest.raises(ValueError, match="old.csv.*season"):
        load(old=[{}, {"season": season}])


def test_missing_file_is_an_error_that_names_it(tmp_path):
    with pytest.raises(FileNotFoundError, match="nowhere.csv"):
        load_stats(tmp_path / "nowhere.csv", tmp_path / "nowhere.csv")


# Summary and order


def test_summary_counts_every_removed_row(load):
    _, summary = load(old=[{}, {}, {"player": "Keeper", "pos_": "GK"}])
    assert summary == {
        "2017-2025": {"rows_read": 3, "copies_removed": 1, "goalkeepers_removed": 1, "rows_kept": 1},
        "2025/26": {"rows_read": 1, "copies_removed": 0, "goalkeepers_removed": 0, "rows_kept": 1},
    }


def test_result_does_not_depend_on_row_order(load):
    rows = [{"player": "B"}, {"player": "A"}, {"player": "A", "season": "1718"}, {"player": "A", "born_": ""}]
    first, _ = load(old=rows)
    second, _ = load(old=rows[::-1])
    pd.testing.assert_frame_equal(first, second)


# The real files. Skipped on a computer without the data folder.

needs_real_files = pytest.mark.skipif(
    not (OLD_FILE.exists() and NEW_FILE.exists()), reason="raw data files are not here")


@pytest.fixture(scope="module")
def real():
    return load_stats()


@needs_real_files
def test_real_torrasi_has_one_row(real):
    table, _ = real
    row = only(table[table["year_ending"] == 2018], "Emanuele Torrasi")
    assert row["club"] == "Milan"


@needs_real_files
def test_real_goals_shots_on_target_and_shots_are_possible(real):
    table, _ = real
    assert not (table["goals"] > table["shots_on_target"]).any()
    assert not (table["shots_on_target"] > table["shots"]).any()


@needs_real_files
def test_real_starts_are_never_above_matches(real):
    table, _ = real
    assert table["matches"].between(1, 38).all()
    assert not (table["starts"] > table["matches"]).any()


@needs_real_files
def test_real_nations_are_written_the_same_way_in_both_files(real):
    table, _ = real
    assert table["nation"].dropna().str.fullmatch("[A-Z]{3}").all()
    # Mbappé played in the years covered by both files.
    assert table.loc[table["player"] == "Kylian Mbappé", "nation"].unique().tolist() == ["FRA"]


@needs_real_files
def test_real_table_covers_nine_years_and_five_leagues(real):
    table, _ = real
    groups = table.groupby("year_ending")["league"].nunique()
    assert groups.to_dict() == {year: 5 for year in range(2018, 2027)}


@needs_real_files
@pytest.mark.parametrize("year", [2022, 2026])
def test_real_clubs_are_in_the_right_league(real, year):
    table, _ = real
    clubs = table[table["year_ending"] == year].groupby("club")["league"].unique()
    expected = {"Arsenal": "premier_league", "Barcelona": "la_liga", "Milan": "serie_a",
                "Dortmund": "bundesliga", "Lens": "ligue_1"}
    assert {club: list(clubs[club]) for club in expected} == {c: [l] for c, l in expected.items()}


@needs_real_files
def test_real_rows_are_all_accounted_for(real):
    table, summary = real
    assert summary["2017-2025"]["rows_read"] == 22929
    assert summary["2025/26"]["rows_read"] == 2839
    for counts in summary.values():
        removed = counts["copies_removed"] + counts["goalkeepers_removed"]
        assert counts["rows_kept"] == counts["rows_read"] - removed
    assert len(table) == sum(counts["rows_kept"] for counts in summary.values())
