"""Tests for the Transfermarkt loader. They use a tiny DuckDB file with the real table layout."""

import duckdb
import pandas as pd
import pytest

from backend.data.load_transfermarkt import (
    TRANSFERMARKT_FILE, load_player_details, load_season_ends, load_squads, load_starts, load_values,
)


@pytest.fixture
def file(tmp_path):
    """Two players at club 10. Ann is in both tables, Bob only in the line-ups."""
    path = tmp_path / "small.duckdb"
    with duckdb.connect(str(path)) as db:
        # As in the real file, game_id is text in games and a whole number elsewhere.
        db.execute("create table games (game_id varchar, competition_id varchar, season varchar, date date, "
                   "home_club_id integer, away_club_id integer, home_club_name varchar, away_club_name varchar)")
        db.execute("create table appearances (game_id integer, player_id integer, player_club_id integer, "
                   "minutes_played integer)")
        db.execute("create table game_lineups (game_id integer, player_id integer, club_id integer, "
                   "type varchar, position varchar)")
        db.execute("create table players (player_id integer, name varchar, date_of_birth timestamp, "
                   "foot varchar, height_in_cm integer)")
        db.execute("create table player_valuations (player_id integer, date date, market_value_in_eur integer)")
        db.execute("insert into games values "
                   "('1', 'ES1', '2017', '2017-09-01', 10, 20, 'Home FC', 'Away FC'), "
                   "('2', 'ES1', '2017', '2018-05-20', 20, 10, 'Away FC', 'Home FC'), "
                   "('3', 'CUP', '2017', '2018-05-26', 10, 20, 'Home FC', 'Away FC')")
        db.execute("insert into players values (1, 'Ann', '1995-03-01', 'left', 170), "
                   "(2, 'Bob', null, null, null), (3, '', '1990-01-01', 'right', 180)")
        db.execute("insert into appearances values (1, 1, 10, 90), (2, 1, 10, 45), (3, 1, 10, 30), (1, 3, 20, 90)")
        db.execute("insert into game_lineups values (1, 1, 10, 'starting_lineup', 'Left Winger'), "
                   "(2, 1, 10, 'substitutes', 'Left Winger'), (1, 2, 10, 'substitutes', ''), "
                   "(3, 1, 10, 'starting_lineup', 'Centre-Back')")
        db.execute("insert into player_valuations values (1, '2018-06-01', 5000000), (1, '2010-01-01', 0)")
    return path


def squad_row(squads, player_id):
    rows = squads[squads["player_id"] == player_id]
    assert len(rows) == 1
    return rows.iloc[0]


def test_league_minutes_are_added_up_and_cup_matches_are_ignored(file):
    row = squad_row(load_squads(file), 1)
    assert row.to_dict() == {
        "year_ending": 2018, "league": "la_liga", "club_id": 10, "tm_club": "Home FC", "player_id": 1,
        "tm_name": "Ann", "tm_birth_year": 1995, "tm_minutes": 135,
    }


def test_player_found_only_in_the_lineups_is_included_with_unknown_minutes(file):
    row = squad_row(load_squads(file), 2)
    assert row["club_id"] == 10
    assert pd.isna(row["tm_minutes"])
    assert pd.isna(row["tm_birth_year"])


def test_empty_name_counts_as_missing(file):
    assert pd.isna(squad_row(load_squads(file), 3)["tm_name"])


def test_player_without_a_player_record_is_kept_without_a_name(file):
    with duckdb.connect(str(file)) as db:
        db.execute("insert into game_lineups values (1, 4, 10, 'substitutes', 'Attack')")
    assert pd.isna(squad_row(load_squads(file), 4)["tm_name"])


@pytest.mark.parametrize("table, row", [("appearances", "(99, 1, 10, 90)"), ("game_lineups", "(99, 1, 10, null, null)")])
def test_match_without_a_game_is_an_error(file, table, row):
    with duckdb.connect(str(file)) as db:
        db.execute(f"insert into {table} values {row}")
    with pytest.raises(ValueError, match=f"1 rows in {table}.*games"):
        load_squads(file)


def test_missing_file_is_an_error_and_is_not_created(tmp_path):
    with pytest.raises(FileNotFoundError, match="nowhere.duckdb"):
        load_squads(tmp_path / "nowhere.duckdb")
    assert not (tmp_path / "nowhere.duckdb").exists()


def test_file_is_opened_read_only(file):
    # DuckDB refuses a writing connection while a read-only one is open.
    with duckdb.connect(str(file), read_only=True):
        load_squads(file)


def test_season_ends_with_the_last_league_match(file):
    # The cup final on 26 May is later, but it is not a league match.
    assert load_season_ends(file).to_dict("records") == [
        {"year_ending": 2018, "league": "la_liga", "season_end": pd.Timestamp("2018-05-20")}]


def test_starts_leave_out_substitutes_and_cup_matches(file):
    assert load_starts(file).to_dict("records") == [
        {"year_ending": 2018, "player_id": 1, "date": pd.Timestamp("2017-09-01"), "line_up_position": "Left Winger"}]


def test_value_of_zero_is_not_a_value(file):
    assert load_values(file).to_dict("records") == [
        {"player_id": 1, "date": pd.Timestamp("2018-06-01"), "value_eur": 5000000}]


def test_player_details(file):
    details = load_player_details(file).set_index("player_id")
    assert details.loc[1].to_dict() == {
        "name": "Ann", "birth_date": pd.Timestamp("1995-03-01"), "foot": "left", "height_in_cm": 170}
    assert details.loc[2, ["birth_date", "foot", "height_in_cm"]].isna().all()


@pytest.mark.skipif(not TRANSFERMARKT_FILE.exists(), reason="raw data files are not here")
def test_real_squads_cover_nine_years_and_five_leagues():
    squads = load_squads()
    clubs = squads.groupby(["year_ending", "league"])["club_id"].nunique()
    assert len(clubs) == 45
    assert clubs.isin([18, 20]).all()
    assert not squads.duplicated(["year_ending", "club_id", "player_id"]).any()
    # Benzema's 2020/21 matches are missing from appearances but present in the line-ups.
    assert ((squads["tm_name"] == "Karim Benzema") & (squads["year_ending"] == 2021)).sum() == 1
