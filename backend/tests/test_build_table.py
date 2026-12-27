"""Tests for the final table: one row per player per year."""

import pandas as pd
import pytest

from backend.build_data import main
from backend.data.build_table import LIMITS, build_table
from backend.data.load_stats import NEW_FILE, OLD_FILE
from backend.data.load_transfermarkt import TRANSFERMARKT_FILE, load_season_ends

STATS = ["goals", "assists", "shots", "shots_on_target", "crosses", "fouls_won", "interceptions", "tackles_won"]

# One ordinary striker in the year to June 2024. Each test changes only what it is about.
STATS_ROW = {
    "year_ending": 2024, "league": "la_liga", "club": "Reds", "player": "Ann Stats", "nation": "ESP",
    "source_position": "FW", "birth_year": 1995, "matches": 30, "starts": 25, "minutes": 1800,
    "team_points_per_match": 1.5, "goals": 10, "assists": 4, "shots": 40, "shots_on_target": 20, "crosses": 8,
    "fouls_won": 16, "interceptions": 6, "tackles_won": 12, "yellow_cards": 3, "red_cards": 1,
    "club_id": 10, "player_id": 1, "match": "exact",
}
SEASON_ENDS = pd.DataFrame({
    "year_ending": [2024, 2024, 2020], "league": ["la_liga", "serie_a", "la_liga"],
    "season_end": pd.to_datetime(["2024-05-26", "2024-06-02", "2020-03-08"]),
})
VALUES = [("2023-06-20", 8_000_000), ("2023-12-15", 9_000_000), ("2024-06-10", 12_000_000)]
DETAILS = {"player_id": 1, "name": "Ann", "birth_date": "1995-06-10", "foot": "left", "height_in_cm": 170}


def build(rows=({},), values=VALUES, starts=("Centre-Forward",), details=None, season_ends=SEASON_ENDS):
    """Build the table from stats rows (changes to STATS_ROW), values, and starting positions in date order."""
    matched = pd.DataFrame([STATS_ROW | row for row in rows])
    whole = ["matches", "starts", "minutes", *STATS, "yellow_cards", "red_cards", "player_id"]
    matched = matched.astype({column: "Int64" for column in whole} | {"team_points_per_match": "float"})
    values = pd.DataFrame([(1, pd.Timestamp(date), value) for date, value in values],
                          columns=["player_id", "date", "value_eur"])
    starts = pd.DataFrame([(year, 1, pd.Timestamp("2023-09-01") + pd.Timedelta(days=day), position)
                           for year in (2020, 2024) for day, position in enumerate(starts)],
                          columns=["year_ending", "player_id", "date", "line_up_position"])
    details = pd.DataFrame(details if isinstance(details, list) else [DETAILS | (details or {})])
    details["birth_date"] = pd.to_datetime(details["birth_date"])
    return build_table(matched, season_ends, values, starts, details)


def only_row(**inputs):
    table, _ = build(**inputs)
    assert len(table) == 1
    return table.iloc[0]


def reason(**inputs):
    """The reason why the only player was left out."""
    table, left_out = build(**inputs)
    assert len(table) == 0 and len(left_out) == 1
    return left_out.iloc[0]["reason"]


def test_ordinary_player():
    assert only_row().to_dict() == {
        "year_ending": 2024, "player_id": 1, "name": "Ann", "birth_date": pd.Timestamp("1995-06-10"),
        "nation": "ESP", "clubs": "Reds", "foot": "left", "height_in_cm": 170, "yellow_cards": 3, "red_cards": 1,
        "position": "striker", "league": "la_liga", "age": 29, "previous_value_eur": 8_000_000,
        "mid_season_value_eur": 9_000_000,
        "matches": 30, "starts": 25, "minutes": 1800, "team_points_per_match": 1.5,
        "goals_per_90": 0.5, "assists_per_90": 0.2, "shots_per_90": 2.0, "shots_on_target_per_90": 1.0,
        "crosses_per_90": 0.4, "fouls_won_per_90": 0.8, "interceptions_per_90": 0.3, "tackles_won_per_90": 0.6,
        "previous_value_date": pd.Timestamp("2023-06-20"), "mid_season_value_date": pd.Timestamp("2023-12-15"),
        "value_eur": 12_000_000, "value_date": pd.Timestamp("2024-06-10"),
    }


# Adding up clubs

BLUES = {"club": "Blues", "league": "serie_a", "nation": "FRA",
         "matches": 10, "starts": 10, "minutes": 900, "team_points_per_match": 3.0}


def test_two_clubs_are_added_up():
    row = only_row(rows=[BLUES, {}])
    assert row["matches"] == 40 and row["starts"] == 35 and row["minutes"] == 2700
    assert row["goals_per_90"] == round(20 * 90 / 2700, 2)
    assert row["team_points_per_match"] == 2.0    # (1.5 x 1800 + 3.0 x 900) / 2700
    assert row["yellow_cards"] == 6


def test_league_clubs_and_nation_start_with_the_club_played_for_most():
    row = only_row(rows=[BLUES, {}])
    assert (row["league"], row["clubs"], row["nation"]) == ("la_liga", "Reds / Blues", "ESP")


def test_clubs_in_one_league_are_ordered_by_minutes():
    less, more = BLUES | {"league": "la_liga"}, {}
    assert only_row(rows=[less, more])["clubs"] == "Reds / Blues"
    less, more = {"minutes": 900, "matches": 10, "starts": 10}, BLUES | {"league": "la_liga", "minutes": 901, "matches": 11}
    assert only_row(rows=[less, more])["clubs"] == "Blues / Reds"


def test_league_is_where_the_player_played_most_over_all_clubs():
    rows = [{"minutes": 1000, "matches": 15, "starts": 10}, BLUES, BLUES | {"club": "Greens", "minutes": 700}]
    assert only_row(rows=rows)["league"] == "serie_a"


def test_two_clubs_can_reach_900_minutes_together():
    half = {"minutes": 450, "goals": 2, "shots_on_target": 5, "shots": 10}
    assert only_row(rows=[half, BLUES | half])["minutes"] == 900


def test_team_points_are_rounded_to_two_decimals():
    assert only_row(rows=[{}, BLUES | {"team_points_per_match": 1.6}])["team_points_per_match"] == 1.53


def test_blank_team_points_do_not_count_as_zero():
    rows = [{}, BLUES | {"team_points_per_match": None}]
    assert only_row(rows=rows)["team_points_per_match"] == 1.5


# Who is left out


def test_player_under_900_minutes_is_not_in_the_table():
    table, left_out = build(rows=[{"minutes": 899}])
    assert len(table) == 0 and len(left_out) == 0


def test_covid_year_is_not_in_the_table():
    table, left_out = build(rows=[{"year_ending": 2020}], values=[(day, 1) for day in ("2019-06-20", "2019-12-15", "2020-08-01")])
    assert len(table) == 0 and len(left_out) == 0


def test_unmatched_stats_row_is_listed():
    others = [{}, {"minutes": 200, "player_id": None, "player": "Stranger", "match": None}]
    table, left_out = build(rows=others)
    assert len(table) == 1
    assert left_out[["player", "reason"]].values.tolist() == [["Stranger", "no Transfermarkt match"]]


def test_too_many_unmatched_regular_players_is_an_error():
    with pytest.raises(ValueError, match="2024.*98.0%"):
        build(rows=[{}] * 98 + [{"player_id": None}] * 2)


def test_left_out_list_is_in_order():
    strangers = [{"minutes": 200, "player_id": None, "player": name} for name in ["Zed", "Abe"]]
    _, left_out = build(rows=[{}, *strangers])
    assert left_out["player"].tolist() == ["Abe", "Zed"]


def test_player_with_two_sets_of_details_is_an_error():
    with pytest.raises(ValueError, match="many-to-one"):
        build(details=[DETAILS, DETAILS])


def test_missing_information_is_listed_with_its_reason():
    assert reason(rows=[{"team_points_per_match": None}]) == "a stat is missing"
    assert reason(rows=[{"crosses": None}]) == "a stat is missing"
    assert reason(details={"birth_date": None}) == "no birth date"
    assert reason(starts=["Goalkeeper"]) == "no outfield position"
    assert reason(starts=[]) == "no outfield position"


def test_blank_stat_at_one_of_two_clubs_is_not_treated_as_zero():
    assert reason(rows=[{}, BLUES | {"crosses": None}]) == "a stat is missing"


@pytest.mark.parametrize("change", [
    {"minutes": 2701}, {"starts": 31}, {"shots_on_target": 41}, {"goals": 21},
])
def test_impossible_numbers_are_listed(change):
    assert reason(rows=[change]) == "impossible numbers"


def test_full_time_in_every_match_is_possible():
    assert only_row(rows=[{"minutes": 2700}])["minutes"] == 2700


def test_number_outside_the_slider_limits_is_an_error():
    with pytest.raises(ValueError, match="crosses_per_90.*Ann"):
        build(rows=[{"crosses": 300}])


# Position


@pytest.mark.parametrize("line_up_position, position", [
    ("Centre-Back", "centre_back"), ("Sweeper", "centre_back"), ("Left-Back", "full_back"), ("Right-Back", "full_back"),
    ("Defensive Midfield", "midfielder"), ("Central Midfield", "midfielder"), ("Attacking Midfield", "winger"),
    ("Left Midfield", "winger"), ("Right Midfield", "winger"), ("Left Winger", "winger"), ("Right Winger", "winger"),
    ("Centre-Forward", "striker"), ("Second Striker", "striker"),
])
def test_line_up_positions_become_five_positions(line_up_position, position):
    assert only_row(starts=[line_up_position])["position"] == position


def test_left_and_right_wing_starts_count_together():
    starts = ["Left Winger"] * 2 + ["Right Winger"] * 2 + ["Centre-Forward"] * 3
    assert only_row(starts=starts)["position"] == "winger"


def test_a_tie_goes_to_the_most_recent_position():
    assert only_row(starts=["Centre-Back", "Left-Back", "Left-Back", "Centre-Back"])["position"] == "centre_back"
    assert only_row(starts=["Centre-Back", "Centre-Back", "Left-Back", "Left-Back"])["position"] == "full_back"


def test_vague_position_is_skipped():
    assert only_row(starts=["Defender", "Defender", "", "Centre-Forward"])["position"] == "striker"


def test_new_position_name_is_an_error():
    with pytest.raises(ValueError, match="Wing-Back"):
        build(starts=["Wing-Back"])


# Values and dates


@pytest.mark.parametrize("dates, expected", [
    (["2024-05-26", "2024-05-27"], "2024-05-27"),    # the day of the last match is too early
    (["2024-07-01", "2024-06-01"], "2024-06-01"),    # the first one after the season
    (["2024-08-31"], "2024-08-31"),                  # the last day allowed
    (["2024-09-01"], None),
    (["2024-05-01"], None),
])
def test_value_is_the_first_one_after_the_season(dates, expected):
    row = only_row(values=[*VALUES[:2], *[(date, 5_000_000) for date in dates]])
    assert (None if pd.isna(row["value_date"]) else str(row["value_date"].date())) == expected
    assert pd.isna(row["value_eur"]) == (expected is None)


@pytest.mark.parametrize("season_end", ["2024-04-30", None])
def test_unfinished_season_is_an_error(season_end):
    ends = pd.DataFrame({"year_ending": [2024], "league": ["la_liga"], "season_end": pd.to_datetime([season_end])})
    with pytest.raises(ValueError, match="la_liga.*2024"):
        build(season_ends=ends)


def test_league_without_any_matches_is_an_error():
    with pytest.raises(ValueError, match="la_liga.*2024"):
        build(season_ends=SEASON_ENDS[SEASON_ENDS["league"] == "serie_a"])


def test_two_ends_for_one_season_are_an_error():
    with pytest.raises(pd.errors.MergeError):
        build(season_ends=pd.concat([SEASON_ENDS, SEASON_ENDS]))


def test_value_waits_for_the_later_of_two_league_ends():
    values = [*VALUES[:2], ("2024-05-30", 1_000_000), ("2024-06-05", 2_000_000)]
    assert only_row(rows=[{}, BLUES], values=values)["value_eur"] == 2_000_000


@pytest.mark.parametrize("dates, expected", [
    (["2023-06-20", "2023-08-31", "2023-09-01"], "2023-08-31"),    # the last one up to 31 August
    (["2022-09-01"], "2022-09-01"),                                # just under 12 months older
    (["2022-08-31"], None),
    (["2023-09-01"], None),
])
def test_previous_value_is_the_last_one_before_the_year(dates, expected):
    values = [*[(date, 5_000_000) for date in dates], *VALUES[1:]]
    if expected is None:
        assert reason(values=values) == "no value before the year"
    else:
        assert str(only_row(values=values)["previous_value_date"].date()) == expected


@pytest.mark.parametrize("dates, expected", [
    (["2023-09-01"], "2023-09-01"),
    (["2023-10-10", "2024-02-29", "2024-03-01"], "2024-02-29"),    # the last one up to the end of February
    (["2023-08-31"], None),
    (["2024-03-01"], None),
])
def test_mid_season_value_is_the_last_one_from_september_to_february(dates, expected):
    values = [VALUES[0], *[(date, 5_000_000) for date in dates], VALUES[2]]
    if expected is None:
        assert reason(values=values) == "no value during the season"
    else:
        assert str(only_row(values=values)["mid_season_value_date"].date()) == expected


@pytest.mark.parametrize("birth_date, age", [("1995-06-10", 29), ("1995-06-11", 28)])
def test_age_is_counted_on_the_day_of_the_value(birth_date, age):
    assert only_row(details={"birth_date": birth_date})["age"] == age


@pytest.mark.parametrize("birth_date, age", [("1995-06-30", 29), ("1995-07-01", 28)])
def test_age_without_a_value_is_counted_on_30_june(birth_date, age):
    assert only_row(values=VALUES[:2], details={"birth_date": birth_date})["age"] == age


# The real files and the command

needs_real_files = pytest.mark.skipif(
    not (OLD_FILE.exists() and NEW_FILE.exists() and TRANSFERMARKT_FILE.exists()), reason="raw data files are not here")


@pytest.fixture(scope="module")
def folder(tmp_path_factory):
    folder = tmp_path_factory.mktemp("artifacts")
    main(folder)
    return folder


@pytest.fixture(scope="module")
def real(folder):
    dates = ["birth_date", "value_date", "previous_value_date", "mid_season_value_date"]
    return pd.read_csv(folder / "players_table.csv", parse_dates=dates)


@needs_real_files
def test_real_table_has_one_row_per_player_and_year(real):
    assert not real.duplicated(["year_ending", "player_id"]).any()
    assert sorted(real["year_ending"].unique()) == [2018, 2019, 2021, 2022, 2023, 2024, 2025, 2026]
    assert (real["value_eur"].notna().groupby(real["year_ending"]).mean() > 0.95).all()


@needs_real_files
def test_real_values_come_after_the_stats_and_previous_values_before(real):
    ends = load_season_ends()
    ends["league_end"] = ends["season_end"]
    rows = real.merge(ends, on=["year_ending", "league"]).dropna(subset=["value_date"])
    year = rows["year_ending"].astype(str)
    assert (rows["value_date"] > rows["league_end"]).all()
    assert (rows["value_date"] <= pd.to_datetime(year + "-08-31")).all()
    assert (rows["previous_value_date"] <= pd.to_datetime((rows["year_ending"] - 1).astype(str) + "-08-31")).all()
    assert (rows["mid_season_value_date"] > rows["previous_value_date"]).all()
    assert rows["mid_season_value_date"].dt.month.isin([9, 10, 11, 12, 1, 2]).all()
    assert (rows["value_date"] - rows["mid_season_value_date"]).min().days >= 60


@needs_real_files
def test_real_inputs_are_complete_and_inside_the_limits(real):
    # The 17 inputs without position and league, as agreed in the plan.
    assert LIMITS == {
        "age": (16, 43), "previous_value_eur": (25_000, 200_000_000),
        "mid_season_value_eur": (25_000, 200_000_000), "matches": (1, 40), "starts": (0, 38),
        "minutes": (900, 3420), "team_points_per_match": (0, 3), "goals_per_90": (0, 1.6), "assists_per_90": (0, 0.9),
        "shots_per_90": (0, 7.5), "shots_on_target_per_90": (0, 3.1), "crosses_per_90": (0, 13.5),
        "fouls_won_per_90": (0, 5.5), "interceptions_per_90": (0, 4.5), "tackles_won_per_90": (0, 4.2),
    }
    assert real[["position", "league", *LIMITS]].notna().all().all()
    for column, (low, high) in LIMITS.items():
        assert real[column].between(low, high).all(), column


@needs_real_files
def test_command_gives_identical_files_every_time(folder, tmp_path, capsys):
    main(tmp_path)
    assert "2026" in capsys.readouterr().out
    for name in ["players_table.csv", "left_out.csv"]:
        assert (folder / name).read_bytes() == (tmp_path / name).read_bytes()
