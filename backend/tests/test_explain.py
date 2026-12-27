"""Tests for the numbers behind the charts "style profile" and "what shaped this prediction"."""

import pandas as pd
import pytest

from backend.ml.explain import PARTS, describe_style, find_drivers, rank_stats, share_below, typical_inputs
from backend.ml.features import INPUTS, LEAGUES, STATS

# One player and one typical player, with numbers that are easy to add up.
PLAYER = {
    "position": "winger", "league": "la_liga", "age": 20,
    "previous_value_eur": 40_000_000, "mid_season_value_eur": 50_000_000,
    "matches": 30, "starts": 20, "minutes": 2000, "team_points_per_match": 2.0,
    "goals_per_90": 0.5, "assists_per_90": 0.2, "shots_per_90": 3.0, "shots_on_target_per_90": 1.0,
    "crosses_per_90": 4.0, "fouls_won_per_90": 2.0, "interceptions_per_90": 0.3, "tackles_won_per_90": 0.6,
}
TYPICAL = {
    "age": 25, "previous_value_eur": 10_000_000, "mid_season_value_eur": 12_000_000,
    "matches": 28.5, "starts": 18, "minutes": 1800, "team_points_per_match": 1.4,
    "goals_per_90": 0.2, "assists_per_90": 0.1, "shots_per_90": 2.0, "shots_on_target_per_90": 0.7,
    "crosses_per_90": 3.0, "fouls_won_per_90": 1.0, "interceptions_per_90": 0.5, "tackles_won_per_90": 0.8,
}
LEAGUE_PRICES = {"premier_league": 9e6, "la_liga": 5e6, "serie_a": 4e6, "bundesliga": 3e6, "ligue_1": 0}


class MadeUpModel:
    """Adds up the inputs with simple prices, so every effect can be worked out by hand."""

    def predict(self, rows):
        return (
            rows["previous_value_eur"] + rows["mid_season_value_eur"] - 1e6 * rows["age"]
            + rows["league"].map(LEAGUE_PRICES)
            + 1e5 * rows["matches"] + 1e4 * rows["starts"] + 1e3 * rows["minutes"]
            + 1e6 * rows["team_points_per_match"]
            + 1e6 * rows[["goals_per_90", "assists_per_90", "shots_per_90", "shots_on_target_per_90",
                          "crosses_per_90", "fouls_won_per_90"]].sum(axis=1)
            - 1e7 * rows[["interceptions_per_90", "tackles_won_per_90"]].sum(axis=1))


def drivers_of(player, typical=TYPICAL):
    row = pd.DataFrame([player])
    predicted = MadeUpModel().predict(row).iloc[0]
    return predicted, find_drivers(MadeUpModel(), row, predicted, typical)


# What shaped this prediction


def test_every_input_except_position_belongs_to_exactly_one_part():
    names = [name for part in PARTS.values() for name in part]
    assert sorted(names) == sorted(set(INPUTS) - {"position"})
    assert list(PARTS) == ["earlier_values", "age", "league", "playing_time", "team_points", "attacking", "defending"]


def test_effects_match_a_calculation_by_hand():
    predicted, drivers = drivers_of(PLAYER)
    effects = {
        "earlier_values": 68_000_000,       # 90 million instead of 22
        "age": 5_000_000,                   # 5 years younger, 1 million a year
        "defending": 4_000_000,             # 0.9 instead of 1.3, at minus 10 million
        "attacking": 3_700_000,             # 10.7 instead of 7.0, at 1 million
        "league": 1_000_000,                # the middle league is Serie A: 5 million instead of 4
        "team_points": 600_000,
        "playing_time": 370_000,            # 150,000 + 20,000 + 200,000
    }
    assert [driver["key"] for driver in drivers] == list(effects)
    for driver in drivers:
        assert set(driver) == {"key", "typical_prediction_eur", "effect_eur"}
        assert driver["effect_eur"] == pytest.approx(effects[driver["key"]], abs=1)
        assert driver["typical_prediction_eur"] + driver["effect_eur"] == round(predicted)
        assert isinstance(driver["effect_eur"], int) and isinstance(driver["typical_prediction_eur"], int)


def test_large_negative_effects_come_first_too():
    _, drivers = drivers_of({**PLAYER, "previous_value_eur": 10_000_000, "mid_season_value_eur": 12_000_000, "age": 40})
    assert drivers[0]["key"] == "age" and drivers[0]["effect_eur"] == -15_000_000
    assert drivers[-1] == {**drivers[-1], "key": "earlier_values", "effect_eur": 0}


def test_a_typical_player_has_no_effects():
    _, drivers = drivers_of({**TYPICAL, "position": "winger", "league": "serie_a"})
    assert [driver["effect_eur"] for driver in drivers] == [0] * 7
    assert [driver["key"] for driver in drivers] == list(PARTS)


@pytest.mark.parametrize("league", LEAGUES)
def test_league_is_compared_with_the_middle_of_the_five_leagues(league):
    _, drivers = drivers_of({**PLAYER, "league": league})
    effect = next(driver["effect_eur"] for driver in drivers if driver["key"] == "league")
    assert effect == LEAGUE_PRICES[league] - 4e6


def test_typical_is_the_middle_value_of_each_position_at_the_latest_prices():
    rows = pd.DataFrame([
        {**PLAYER, "year_ending": year, "position": position, "value_eur": value, "age": age,
         "previous_value_eur": 10e6, "mid_season_value_eur": 20e6, "goals_per_90": goals}
        for year, position, value, age, goals in [
            # Prices doubled from 2024 to 2025, so the earlier values of 2024 count twice.
            (2024, "winger", 1e6, 20, 0.0), (2024, "winger", 1e6, 21, 0.1), (2024, "striker", 1e6, 30, 0.7),
            (2025, "winger", 2e6, 22, 0.2), (2025, "winger", 2e6, 35, 0.31), (2025, "striker", 2e6, 31, 0.8)]])
    typical = typical_inputs(rows)
    assert set(typical) == {"winger", "striker"}
    assert set(typical["winger"]) == set(INPUTS) - {"position", "league"}
    assert typical["winger"]["age"] == 21.5 and typical["striker"]["age"] == 30.5
    assert typical["winger"]["goals_per_90"] == 0.15 and typical["striker"]["goals_per_90"] == 0.75
    assert typical["winger"]["previous_value_eur"] == 15e6 and typical["winger"]["mid_season_value_eur"] == 30e6


# Style profile


@pytest.mark.parametrize("value, share", [
    (0, 25),        # nobody lower, two of four the same
    (0.1, 50),      # between two values
    (0.2, 62), (0.5, 88), (0.6, 100),
])
def test_share_below_counts_half_of_the_ties(value, share):
    assert share_below(value, pd.Series([0.5, 0, 0.2, 0])) == share


def test_share_below_when_everyone_is_the_same_or_higher():
    assert share_below(0, pd.Series([0, 0, 0])) == 50
    assert share_below(0, pd.Series([0.1, 0.2])) == 0


def make_players(position, goals):
    return [{**PLAYER, "position": position, "goals_per_90": value} for value in goals]


def test_ranks_by_hand():
    everyone = pd.DataFrame(make_players("winger", [0, 0, 0.2, 0.5]) + make_players("striker", [0.9] * 6))
    ranks = rank_stats({**PLAYER, "goals_per_90": 0.2}, everyone)
    assert [stat["key"] for stat in ranks] == STATS
    assert ranks[0] == {"key": "goals_per_90", "value": 0.2, "percentile": 62}    # (2 + 1/2) of 4 wingers
    assert ranks[1] == {"key": "assists_per_90", "value": 0.2, "percentile": 50}
    assert all(type(stat["percentile"]) is int for stat in ranks)


def test_style_profile_by_hand():
    everyone = pd.DataFrame(make_players("winger", [0, 0, 0.2, 0.5]) + make_players("striker", [0.9] * 6))
    similar = [rank_stats(player, everyone) for player in make_players("winger", [0.2, 0, 0.5])]
    profile = describe_style({**PLAYER, "goals_per_90": 0.3}, similar, everyone)
    assert profile["pool_size"] == 4    # only the same position counts
    assert [stat["key"] for stat in profile["stats"]] == STATS
    assert profile["stats"][0] == {
        "key": "goals_per_90", "value": 0.3, "percentile": 75, "similar_low": 25, "similar_high": 88}
    assert profile["stats"][1] == {
        "key": "assists_per_90", "value": 0.2, "percentile": 50, "similar_low": 50, "similar_high": 50}


def test_style_profile_without_similar_players():
    profile = describe_style(PLAYER, [], pd.DataFrame(make_players("winger", [0, 1])))
    assert all(stat["similar_low"] is None and stat["similar_high"] is None for stat in profile["stats"])
