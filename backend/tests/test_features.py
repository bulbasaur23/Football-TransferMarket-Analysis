"""Tests for turning the 17 inputs into numbers a model can use."""

import numpy as np
import pandas as pd
import pytest

from backend.ml.features import INPUTS, STATS, make_features, measure_seasons


def players(count=60, years=(2024, 2025), seed=0):
    """Made-up players: every position and league, with random stats."""
    random = np.random.default_rng(seed)
    rows = count * len(years)
    table = pd.DataFrame({stat: random.uniform(0, 3, rows).round(2) for stat in STATS})
    table["year_ending"] = np.repeat(years, count)
    table["position"] = np.resize(["centre_back", "full_back", "midfielder", "winger", "striker"], rows)
    table["league"] = np.resize(["premier_league", "la_liga", "serie_a", "bundesliga"], rows)
    table["age"] = random.integers(17, 36, rows)
    table["previous_value_eur"] = random.integers(1, 400, rows) * 100_000
    table["mid_season_value_eur"] = (table["previous_value_eur"] * random.uniform(0.6, 1.6, rows)).round(-5) + 100_000
    table["matches"], table["starts"], table["minutes"] = 30, 20, random.integers(900, 3000, rows)
    table["team_points_per_match"] = random.uniform(0, 3, rows).round(2)
    return table


def test_there_are_seventeen_inputs():
    assert len(INPUTS) == 17
    assert INPUTS[:5] == ["position", "league", "age", "previous_value_eur", "mid_season_value_eur"]


def test_a_stat_is_compared_with_the_same_position_and_season():
    table = players()
    features = make_features(table, measure_seasons(table))
    group = (table["year_ending"] == 2025) & (table["position"] == "striker")
    roots = np.sqrt(table.loc[group, "goals_per_90"])
    expected = (roots - roots.mean()) / roots.std()
    np.testing.assert_allclose(features.loc[group, "goals_per_90"], expected)


def test_one_player_gets_the_same_features_alone_as_in_the_table():
    table = players()
    seasons = measure_seasons(table)
    alone = make_features(table.iloc[[70]], seasons)
    pd.testing.assert_frame_equal(alone, make_features(table, seasons).iloc[[70]])


def test_only_the_inputs_and_the_season_are_read():
    table = players()
    seasons = measure_seasons(table)
    extra = table.assign(value_eur=1, value_date="2025-06-01", player_id=7, yellow_cards=3)
    pd.testing.assert_frame_equal(make_features(extra, measure_seasons(extra)), make_features(table, seasons))
    assert set(table.columns) == {*INPUTS, "year_ending"}


def test_a_later_season_does_not_change_an_earlier_one():
    table = players()
    early = table[table["year_ending"] == 2024]
    with_later = make_features(table, measure_seasons(table)).loc[early.index]
    pd.testing.assert_frame_equal(with_later, make_features(early, measure_seasons(early)))


def test_league_number_compares_last_years_values_with_the_average_player():
    table = players(count=20, years=(2025,))
    table["league"] = ["premier_league"] * 10 + ["la_liga"] * 10
    table["previous_value_eur"] = [4_000_000] * 10 + [1_000_000] * 10
    features = make_features(table, measure_seasons(table))
    assert features["league"].iloc[0] == pytest.approx(np.log(2))
    assert features["league"].iloc[-1] == pytest.approx(-np.log(2))


def test_league_can_be_yes_no_columns_instead():
    table = players()
    features = make_features(table, measure_seasons(table), league_as="columns")
    assert "league" not in features
    assert (features.filter(like="league_").sum(axis=1) == 1).all()
    assert features.loc[0, "league_premier_league"] == 1
    assert "league_ligue_1" in features    # nobody plays there in this example, but the column must exist


@pytest.mark.parametrize("column, name", [("previous_value_eur", "last_year"), ("mid_season_value_eur", "mid_season")])
def test_earlier_values_are_logarithms_and_can_be_left_out(column, name):
    table = players()
    seasons = measure_seasons(table)
    features = make_features(table, seasons)
    np.testing.assert_allclose(features[name], np.log(table[column]))
    np.testing.assert_allclose(features[f"{name}_x_age"], features[name] * table["age"])
    without = make_features(table, seasons, **{f"use_{name}": False})
    assert set(features) - set(without) == {name, f"{name}_x_age"}


def test_other_inputs_keep_their_own_scale():
    table = players()
    features = make_features(table, measure_seasons(table))
    for column in ["age", "matches", "starts", "minutes", "team_points_per_match"]:
        np.testing.assert_allclose(features[column], table[column])
    np.testing.assert_allclose(features["age_squared"], table["age"] ** 2)
    assert (features.filter(like="position_").sum(axis=1) == 1).all()


@pytest.mark.parametrize("column", ["position", "league"])
def test_a_blank_and_an_unknown_name_together_are_a_clear_error(column):
    table = players()
    rows = table.head(2).assign(**{column: [None, "somewhere"]})
    with pytest.raises(ValueError, match=f"Unknown {column}.*somewhere"):
        make_features(rows, measure_seasons(table))


def test_unknown_season_is_an_error():
    table = players()
    with pytest.raises(ValueError, match="2027"):
        make_features(table.assign(year_ending=2027), measure_seasons(table))


@pytest.mark.parametrize("column, bad", [
    ("position", "goalkeeper"), ("league", "eredivisie"), ("age", np.nan), ("previous_value_eur", 0),
    ("mid_season_value_eur", np.nan),
])
@pytest.mark.parametrize("league_as", ["number", "columns"])
@pytest.mark.filterwarnings("ignore:divide by zero")
def test_bad_input_is_an_error(column, bad, league_as):
    table = players()
    row = table.iloc[[0]].assign(**{column: bad})
    with pytest.raises(ValueError, match=column if column in ("position", "league") else "number"):
        make_features(row, measure_seasons(table), league_as=league_as)
