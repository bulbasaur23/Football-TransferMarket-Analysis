"""Tests for the baselines, the two models and the way they are compared."""

import numpy as np
import pandas as pd
import pytest

from backend.ml import compare_models
from backend.ml.compare_models import (
    SETTINGS, TUNING_YEARS, VERSIONS, average_errors, choose_model, compare, predict_tuning_years,
)
from backend.ml.value_model import (
    ValueModel, errors_by_band, measure_errors, restate_prices, typical_value,
)
from backend.tests.test_features import players

KINDS = [("ridge", {"alpha": 1}), ("boosting", {"max_iter": 100, "max_leaf_nodes": 7})]


def valued_players(years=(2018, 2019, 2021, 2022, 2023, 2024, 2025, 2026), count=60):
    """Made-up players whose value depends on the mid-season value and goals."""
    table = players(count=count, years=years)
    noise = np.random.default_rng(1).normal(0, 0.1, len(table))
    table["value_eur"] = np.exp(np.log(table["mid_season_value_eur"]) + 0.3 * table["goals_per_90"] - 0.3 + noise)
    return table


# Baselines


def test_typical_value_is_the_middle_value_for_position_and_age_group():
    train = pd.DataFrame({"position": ["striker"] * 5 + ["winger"], "age": [21, 22, 23, 24, 20, 22],
                          "value_eur": [1, 2, 9, 50, 70, 100]})
    rows = pd.DataFrame({"position": ["striker"] * 3 + ["winger"], "age": [23, 26, 17, 21]})
    assert typical_value(train, rows).tolist() == [2, 50, 70, 100]


def test_typical_value_without_that_age_group_uses_the_whole_position():
    train = pd.DataFrame({"position": ["striker"] * 3, "age": [21, 22, 25], "value_eur": [1, 3, 8]})
    rows = pd.DataFrame({"position": ["striker"] * 2, "age": [30, 43]}, index=[5, 9])
    result = typical_value(train, rows)
    assert result.tolist() == [3, 3] and result.index.tolist() == [5, 9]


def test_age_groups_start_and_end_at_the_planned_ages():
    ages = [20, 21, 23, 24, 26, 27, 29, 30]
    train = pd.DataFrame({"position": "striker", "age": ages, "value_eur": [1, 20, 20, 300, 300, 4000, 4000, 50000]})
    assert typical_value(train, train).tolist() == train["value_eur"].tolist()


# Prices


def test_older_values_are_restated_at_the_latest_price_level():
    rows = pd.DataFrame({"year_ending": [2024, 2024, 2024, 2025, 2025, 2025], "value_eur": [1, 2, 4, 3, 6, 9],
                         "previous_value_eur": [2, 2, 2, 5, 5, 5], "mid_season_value_eur": [1, 1, 1, 7, 7, 7]})
    restated = restate_prices(rows)
    np.testing.assert_allclose(restated["value_eur"], [3, 6, 12, 3, 6, 9])
    np.testing.assert_allclose(restated["previous_value_eur"], [6, 6, 6, 5, 5, 5])
    np.testing.assert_allclose(restated["mid_season_value_eur"], [3, 3, 3, 7, 7, 7])
    assert rows["value_eur"].tolist() == [1, 2, 4, 3, 6, 9]


# Models


@pytest.mark.parametrize("kind, settings", KINDS)
def test_model_learns_and_predicts_euros(kind, settings):
    table = valued_players()
    train, new = table[table["year_ending"] < 2025], table[table["year_ending"] == 2025]
    predicted = ValueModel(kind, settings).fit(train, table).predict(new)
    assert predicted.index.equals(new.index)
    assert measure_errors(new["value_eur"], predicted)["log_error"] < measure_errors(
        new["value_eur"], new["mid_season_value_eur"])["log_error"]


@pytest.mark.parametrize("kind, settings", KINDS)
def test_changing_the_answers_of_the_tested_year_changes_nothing(kind, settings):
    table = valued_players()
    train, new = table[table["year_ending"] < 2025], table[table["year_ending"] == 2025]
    changed = table.assign(value_eur=table["value_eur"].where(table["year_ending"] < 2025, 123))
    usual = ValueModel(kind, settings).fit(train, table).predict(new)
    same = ValueModel(kind, settings).fit(train, changed).predict(new.drop(columns="value_eur"))
    pd.testing.assert_series_equal(usual, same)


def test_older_answers_are_learned_at_the_latest_price_level():
    # Every value doubles from 2024 to 2025, so a new player should get the 2025 level.
    table = players(years=(2024, 2025, 2026))
    table["previous_value_eur"] = np.where(table["year_ending"] == 2024, 1e6, 2e6)
    table["mid_season_value_eur"] = table["previous_value_eur"]
    table["value_eur"] = np.where(table["year_ending"] == 2024, 2e6, 4e6)
    train, new = table[table["year_ending"] < 2026], table[table["year_ending"] == 2026]
    np.testing.assert_allclose(ValueModel(*KINDS[0]).fit(train, table).predict(new), 4e6)


def test_the_planned_settings_are_used():
    assert SETTINGS["ridge"] == [{"alpha": 0.1}, {"alpha": 1}, {"alpha": 10}, {"alpha": 100}]
    assert sorted((s["max_iter"], s["max_leaf_nodes"]) for s in SETTINGS["boosting"]) == [
        (100, 7), (100, 15), (200, 7), (200, 15), (400, 7), (400, 15)]
    assert ValueModel(*KINDS[1]).model.learning_rate == 0.05
    assert "standardscaler" in ValueModel(*KINDS[0]).model.named_steps


def test_one_player_gets_the_same_prediction_alone():
    table = valued_players()
    model = ValueModel(*KINDS[1]).fit(table[table["year_ending"] < 2025], table)
    new = table[table["year_ending"] == 2025]
    assert model.predict(new.iloc[[3]]).iloc[0] == model.predict(new).iloc[3]


@pytest.mark.parametrize("changes", [changes for changes in VERSIONS.values() if changes])
def test_each_compared_version_really_changes_the_model(changes):
    table = valued_players()
    train, new = table[table["year_ending"] < 2025], table[table["year_ending"] == 2025]
    usual = ValueModel(*KINDS[0]).fit(train, table).predict(new)
    changed = ValueModel(*KINDS[0], **changes).fit(train, table).predict(new)
    assert not np.allclose(usual, changed)


def test_the_compared_versions_are_the_planned_ones():
    assert list(VERSIONS.values()) == [
        {}, {"use_last_year": False}, {"use_mid_season": False}, {"league_as": "columns"}, {"adjust_prices": False}]


def test_boosting_never_stops_early():
    # scikit-learn would switch this on by itself at 10,000 rows, which only the final model has.
    model = ValueModel(*KINDS[1]).fit(valued_players(), valued_players())
    assert model.model.early_stopping is False


def test_unknown_kind_is_an_error():
    with pytest.raises(ValueError, match="forest"):
        ValueModel("forest", {})


# Errors


def test_errors_by_hand():
    errors = measure_errors(pd.Series([10e6, 20e6, 40e6]), pd.Series([5e6, 22e6, 40e6]))
    assert errors["average_error_eur"] == pytest.approx(7e6 / 3)
    assert errors["middle_error_eur"] == pytest.approx(2e6)
    assert errors["typical_percent"] == pytest.approx(10)
    assert errors["log_error"] == pytest.approx((np.log(2) + np.log(1.1)) / 3)
    assert errors["lean"] == pytest.approx((-np.log(2) + np.log(1.1)) / 3)


def test_errors_by_band_use_the_recorded_value():
    actual = pd.Series([1e6, 3e6, 7e6, 8e6, 20e6, 50e6, 90e6])
    bands = errors_by_band(actual, actual + 1e6)
    assert bands["players"].to_dict() == {
        "under €3m": 1, "€3m-8m": 2, "€8m-20m": 1, "€20m-50m": 1, "€50m and over": 2}
    assert (bands["average_error_eur"] == 1e6).all()


# Comparing


@pytest.mark.parametrize("ridge, boosting, chosen", [
    (0.200, 0.190, "boosting"), (0.200, 0.191, "ridge"), (0.200, 0.250, "ridge"),
])
def test_boosting_must_be_five_percent_better(ridge, boosting, chosen):
    assert choose_model({"ridge": ridge, "boosting": boosting}) == chosen
    assert choose_model({"boosting": boosting, "ridge": ridge}) == chosen


def test_each_tuning_year_is_predicted_from_earlier_years_only():
    seen = []

    class Spy:
        def fit(self, train, table):
            seen.append((sorted(train["year_ending"].unique()), int(table["year_ending"].max())))
            return self

        def predict(self, rows):
            seen[-1] += (rows["year_ending"].unique().tolist(),)
            return rows["previous_value_eur"]

    predict_tuning_years(valued_players(), Spy)
    assert TUNING_YEARS == (2022, 2023, 2024, 2025)
    assert seen == [
        ([2018, 2019, 2021], 2022, [2022]), ([2018, 2019, 2021, 2022], 2023, [2023]),
        ([2018, 2019, 2021, 2022, 2023], 2024, [2024]), ([2018, 2019, 2021, 2022, 2023, 2024], 2025, [2025]),
    ]


def test_the_final_test_year_cannot_influence_the_comparison():
    table = valued_players()
    changed = table.copy()
    changed.loc[changed["year_ending"] == 2026, ["value_eur", "goals_per_90"]] = [1, 3.0]

    def make():
        return ValueModel(*KINDS[0])
    pd.testing.assert_series_equal(predict_tuning_years(table, make), predict_tuning_years(changed, make))


def test_players_without_a_value_are_not_used():
    table = valued_players()
    table.loc[table.index[::7], "value_eur"] = np.nan
    predicted = predict_tuning_years(table, lambda: ValueModel(*KINDS[0]))
    expected = table[table["year_ending"].isin(TUNING_YEARS) & table["value_eur"].notna()]
    assert predicted.index.equals(expected.index)
    assert predicted.notna().all()


@pytest.mark.parametrize("kind, settings", KINDS)
def test_same_result_every_time(kind, settings):
    table = valued_players()
    first, second = (predict_tuning_years(table, lambda: ValueModel(kind, settings)) for _ in range(2))
    pd.testing.assert_series_equal(first, second)


def test_years_are_averaged_and_opposite_leans_do_not_cancel():
    table = pd.DataFrame({"year_ending": [2022, 2023, 2023], "value_eur": [1e6, 1e6, 1e6]})
    errors = average_errors(table, pd.Series([2e6, 0.5e6, 0.5e6]))
    assert errors["average_error_eur"] == pytest.approx(0.75e6)
    assert errors["lean"] == pytest.approx(0)
    assert errors["average_lean_size"] == pytest.approx(np.log(2))


def test_compare_measures_the_baselines_and_keeps_the_best_setting(monkeypatch):
    monkeypatch.setattr(compare_models, "SETTINGS", {"ridge": [{"alpha": 1e6}, {"alpha": 1}, {"alpha": 1e5}]})
    table = valued_players()
    results, yearly, best, predictions = compare(table)
    assert best == {"ridge": {"alpha": 1}}

    tuning = table[table["year_ending"].isin(TUNING_YEARS)]
    repeated = predictions["repeat last year's value"]
    assert repeated.tolist() == tuning["previous_value_eur"].tolist()
    assert predictions["repeat mid-season value"].tolist() == tuning["mid_season_value_eur"].tolist()
    first_year = tuning[tuning["year_ending"] == 2022]
    expected = typical_value(table[table["year_ending"] < 2022], first_year)
    pd.testing.assert_series_equal(
        predictions["typical value for position and age"][first_year.index], expected)
    for name, version in [("repeat last year's value", ""), ("repeat mid-season value", ""), ("ridge", "main version")]:
        assert results.loc[(name, version), "log_error"] == pytest.approx(
            average_errors(table, predictions[name])["log_error"])
    of_2022 = measure_errors(first_year["value_eur"], repeated[first_year.index])
    assert yearly.loc[("repeat last year's value", "", 2022), "log_error"] == pytest.approx(of_2022["log_error"])
    assert len(yearly) == len(results) * len(TUNING_YEARS)


def test_the_command_saves_the_errors_of_every_year(monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(compare_models, "SETTINGS", {
        "ridge": [{"alpha": 1}], "boosting": [{"max_iter": 20, "max_leaf_nodes": 7}]})
    monkeypatch.setattr(compare_models, "ARTIFACTS", tmp_path)
    valued_players().to_csv(tmp_path / "players_table.csv", index=False)
    compare_models.main()
    assert "Chosen by the 5% rule" in capsys.readouterr().out
    saved = pd.read_csv(tmp_path / "model_comparison.csv")
    assert sorted(saved["year_ending"].unique()) == list(TUNING_YEARS)
    assert len(saved) == (3 + 2 * len(VERSIONS)) * len(TUNING_YEARS)


def test_the_best_setting_has_the_lowest_log_error(monkeypatch):
    # The first setting is better in euros, the second on the logarithm.
    errors = iter([{"log_error": 0.3, "average_error_eur": 1}, {"log_error": 0.2, "average_error_eur": 9}])
    monkeypatch.setattr(compare_models, "average_errors", lambda table, predicted: next(errors))
    settings = [{"alpha": 1}, {"alpha": 10}]
    assert compare_models.best_setting(valued_players(), "ridge", settings) == {"alpha": 10}
