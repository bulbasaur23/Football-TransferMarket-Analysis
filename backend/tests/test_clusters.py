"""Tests for the playing style groups and the similar players."""

import numpy as np
import pandas as pd
import pytest

from backend.ml import clusters
from backend.ml.clusters import (
    assign_groups, choose_group_count, closest_players, describe, fit_groups, scale_style, try_group_counts,
)
from backend.ml.features import INPUTS, POSITIONS, STATS, make_features, measure_seasons
from backend.tests.test_features import players


def two_styles(each=40):
    """Made-up players: in every position half shoot a lot and half win many tackles."""
    table = players(count=each * 2 * len(POSITIONS), years=(2026,))
    shooters = np.arange(len(table)) // len(POSITIONS) % 2 == 0
    for stat in ("goals_per_90", "shots_per_90", "shots_on_target_per_90"):
        table.loc[shooters, stat] += 20
    for stat in ("interceptions_per_90", "tackles_won_per_90"):
        table.loc[~shooters, stat] += 20
    table["player_id"] = np.arange(len(table)) + 500
    return table, shooters


@pytest.fixture(scope="module")
def fitted():
    table, shooters = two_styles()
    seasons = measure_seasons(table)
    groups, report = fit_groups(table, seasons)
    return table, shooters, seasons, groups, report


def test_the_planned_numbers():
    assert list(clusters.GROUP_COUNTS) == [2, 3, 4, 5, 6]
    assert clusters.SMALLEST_GROUP == 30
    assert list(clusters.SEEDS) == list(range(10))


def test_style_is_the_eight_stats_scaled_as_in_the_value_model():
    table, _ = two_styles()
    seasons = measure_seasons(table)
    style = scale_style(table, seasons)
    assert list(style) == STATS
    pd.testing.assert_frame_equal(style, make_features(table, seasons)[STATS])


def test_only_playing_stats_and_position_decide_the_group(fitted):
    table, _, seasons, groups, _ = fitted
    changed = table.assign(
        age=16, previous_value_eur=25_000, mid_season_value_eur=25_000, league="la_liga", matches=1, starts=0, minutes=900, team_points_per_match=0)
    pd.testing.assert_frame_equal(assign_groups(table, seasons, groups), assign_groups(changed, seasons, groups))


def test_clearly_different_styles_end_up_in_two_groups(fitted):
    table, shooters, seasons, groups, report = fitted
    numbers = assign_groups(table, seasons, groups)["group"]
    for position in POSITIONS:
        here = table["position"] == position
        assert report[position]["group_count"] == 2
        assert numbers[here & shooters].nunique() == numbers[here & ~shooters].nunique() == 1
        assert set(numbers[here & shooters]) != set(numbers[here & ~shooters])


@pytest.mark.parametrize("scores, smallest, chosen", [
    ([0.20, 0.30, 0.10], [90, 40, 30], 3),
    ([0.20, 0.30, 0.10], [90, 29, 30], 2),    # the best score has a group that is too small
    ([0.20, 0.20, 0.30], [90, 40, 30], 4),    # exactly 30 is enough
    ([0.30, 0.30, 0.10], [90, 40, 30], 2),    # equally good, so the simpler choice
])
def test_group_count_has_the_best_score_and_no_tiny_group(scores, smallest, chosen):
    tried = [{"groups": number, "silhouette": score, "smallest_group": size}
             for number, score, size in zip((2, 3, 4), scores, smallest)]
    assert choose_group_count(tried) == chosen


def test_no_allowed_group_count_is_an_error():
    with pytest.raises(ValueError, match="30"):
        choose_group_count([{"groups": 2, "silhouette": 0.9, "smallest_group": 29}])


def test_every_number_of_groups_is_tried_and_measured():
    table, shooters = two_styles()
    seasons = measure_seasons(table)
    strikers = table["position"] == "striker"
    tried = try_group_counts(scale_style(table, seasons)[strikers])
    assert [row["groups"] for row in tried] == [2, 3, 4, 5, 6]
    assert tried[0]["smallest_group"] == 40
    assert all(row["smallest_group"] <= 80 // row["groups"] for row in tried)
    # By hand: how much closer is each player to the own group than to the other one?
    style = scale_style(table, seasons)[strikers].to_numpy()
    distances = np.linalg.norm(style[:, None] - style[None], axis=2)
    same = shooters[strikers][:, None] == shooters[strikers][None]
    own, other = (distances * same).sum(axis=1) / 39, (distances * ~same).sum(axis=1) / 40
    assert tried[0]["silhouette"] == pytest.approx(((other - own) / np.maximum(own, other)).mean())


def test_report_shows_every_try_and_how_stable_the_choice_is(fitted):
    *_, report = fitted
    assert list(report) == POSITIONS
    for position in POSITIONS:
        assert [row["groups"] for row in report[position]["tried"]] == [2, 3, 4, 5, 6]
        assert report[position]["seeds_with_same_choice"] == 10
        assert report[position]["lowest_agreement"] == pytest.approx(1)
        assert sorted(group["size"] for group in report[position]["groups"]) == [40, 40]


def test_unstable_groups_are_reported(monkeypatch):
    # Without any real styles, single random starts give different groups for different seeds.
    monkeypatch.setattr(clusters, "STARTS", 1)
    monkeypatch.setattr(clusters, "GROUP_COUNTS", [6])
    monkeypatch.setattr(clusters, "SMALLEST_GROUP", 1)
    table = players(count=400, years=(2026,))
    groups, report = fit_groups(table, measure_seasons(table))
    assert report["striker"]["lowest_agreement"] < 0.9
    assert groups["striker"].random_state == 0


def test_every_group_gets_its_own_description(fitted):
    table, _, seasons, groups, report = fitted
    style, numbers = scale_style(table, seasons), assign_groups(table, seasons, groups)["group"]
    for position in POSITIONS:
        for group in report[position]["groups"]:
            members = (table["position"] == position) & (numbers == group["group"])
            assert group["size"] == members.sum()
            assert group["description"] == describe(style[members].mean(), position)


def test_every_seed_is_really_tried(monkeypatch):
    seeds = []
    real = clusters.try_group_counts
    monkeypatch.setattr(clusters, "POSITIONS", ["striker"])
    monkeypatch.setattr(clusters, "GROUP_COUNTS", [2])
    monkeypatch.setattr(clusters, "try_group_counts", lambda style, seed: seeds.append(seed) or real(style, seed))
    table, _ = two_styles()
    fit_groups(table, measure_seasons(table))
    assert seeds == list(range(10))


def test_seeds_that_choose_differently_are_counted(monkeypatch):
    choices = iter([2] * 7 + [3] * 3)
    monkeypatch.setattr(clusters, "POSITIONS", ["striker"])
    monkeypatch.setattr(clusters, "choose_group_count", lambda tried: next(choices))
    table, _ = two_styles()
    _, report = fit_groups(table, measure_seasons(table))
    assert report["striker"]["group_count"] == 2
    assert report["striker"]["seeds_with_same_choice"] == 7


def test_each_kmeans_keeps_the_best_of_twenty_starts():
    kmeans = clusters.make_kmeans(3, 4)
    assert (kmeans.n_clusters, kmeans.n_init, kmeans.random_state) == (3, 20, 4)


def striker_between(groups, seasons, first_distance):
    """A made-up striker on the line between both centres, this share of the way from the first one."""
    first, second = groups["striker"].cluster_centers_
    style = first + first_distance * (second - first)
    normal = seasons["stats"].loc[(2026, "striker")]
    roots = style * normal.xs("std", level=1)[STATS].to_numpy() + normal.xs("mean", level=1)[STATS].to_numpy()
    table, _ = two_styles()
    return table[table["position"] == "striker"].iloc[[0]].assign(**dict(zip(STATS, roots ** 2)))


@pytest.mark.parametrize("farther, near_edge", [(1.0, True), (1.09, True), (1.11, False), (3.0, False)])
def test_near_the_edge_means_the_second_centre_is_at_most_ten_percent_farther(fitted, farther, near_edge):
    _, _, seasons, groups, _ = fitted
    player = striker_between(groups, seasons, 1 / (1 + farther))
    assert assign_groups(player, seasons, groups)["near_edge"].tolist() == [near_edge]


@pytest.mark.parametrize("share, group", [(0.2, 0), (0.8, 1)])
def test_a_player_belongs_to_the_nearest_centre(fitted, share, group):
    _, _, seasons, groups, _ = fitted
    player = striker_between(groups, seasons, share)
    assert assign_groups(player, seasons, groups)["group"].tolist() == [group]


def pool_on_a_line():
    """Six strikers and one winger whose style differs only in goals."""
    pool = pd.DataFrame(0.0, index=range(8), columns=STATS)
    pool["goals_per_90"] = [0, 1, 2, 3, 4, 5, 0.1, 0.1]
    pool["position"] = ["striker"] * 7 + ["winger"]
    pool["group"] = [0, 0, 0, 0, 0, 0, 1, 0]
    pool["player_id"] = [10, 11, 12, 13, 14, 15, 16, 17]
    return pool


def test_closest_players_come_from_the_same_position_and_group():
    pool = pool_on_a_line()
    result = closest_players(pool.iloc[0], pool, leave_out=10)
    assert result["player_id"].tolist() == [11, 12, 13, 14, 15]
    assert result["distance"].tolist() == [1, 2, 3, 4, 5]


def test_the_chosen_player_is_only_left_out_when_named():
    pool = pool_on_a_line()
    assert closest_players(pool.iloc[0], pool, count=2)["player_id"].tolist() == [10, 11]


def test_five_players_unless_the_group_is_smaller():
    pool = pool_on_a_line()
    assert len(closest_players(pool.iloc[0], pool)) == 5
    assert len(closest_players(pool.iloc[7], pool)) == 1


def test_equal_distances_are_ordered_by_player_id():
    pool = pool_on_a_line().iloc[::-1]
    middle = pool[pool["player_id"] == 12].iloc[0]
    assert closest_players(middle, pool, leave_out=12)["player_id"].tolist() == [11, 13, 10, 14, 15]


def test_distance_uses_all_eight_stats():
    pool = pool_on_a_line()
    player = pool.iloc[0].copy()
    player[STATS] = 1.0
    # Player 11 has the same goals, and differs by 1 in the other seven stats.
    assert closest_players(player, pool)["distance"].iloc[0] == pytest.approx(np.sqrt(7))


@pytest.mark.parametrize("changes, text", [
    ({"goals_per_90": 0.9, "shots_per_90": 1.2, "crosses_per_90": 0.1}, "More shots and goals than the average striker"),
    ({"goals_per_90": -0.9, "shots_per_90": -1.2}, "Fewer shots and goals than the average striker"),
    ({"crosses_per_90": 0.9, "shots_per_90": -1.2}, "Fewer shots and more crosses than the average striker"),
])
def test_description_names_the_two_most_unusual_stats(changes, text):
    centre = pd.Series({**dict.fromkeys(STATS, 0.0), **changes})
    assert describe(centre, "striker") == text


def test_same_groups_every_time(fitted):
    table, _, seasons, groups, report = fitted
    again, report_again = fit_groups(table, seasons)
    assert report == report_again
    pd.testing.assert_frame_equal(assign_groups(table, seasons, groups), assign_groups(table, seasons, again))


def test_a_single_typed_player_gets_a_group(fitted):
    table, _, seasons, groups, _ = fitted
    everyone = assign_groups(table, seasons, groups)
    typed = table.iloc[[7]][[*INPUTS, "year_ending"]]
    pd.testing.assert_frame_equal(assign_groups(typed, seasons, groups), everyone.iloc[[7]])
