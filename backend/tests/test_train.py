"""Tests for the final model, its single test and the saved files. All players here are made up."""

import json
from contextlib import contextmanager

import joblib
import numpy as np
import pandas as pd
import pytest
import sklearn

from backend import train
from backend.data.match_players import clean_name
from backend.ml import clusters
from backend.ml.clusters import assign_groups, scale_style
from backend.ml.compare_models import SETTINGS as TRIED, predict_tuning_years
from backend.ml.explain import typical_inputs
from backend.ml.labels import fair_ranges
from backend.ml.features import INPUTS, LEAGUES, STATS
from backend.ml.value_model import ValueModel, errors_by_band, measure_errors, restate_prices, typical_value
from backend.tests.test_value_model import valued_players
from backend.train import main, train_and_test


FINAL_SETTINGS = dict(train.SETTINGS)


@pytest.fixture(scope="module", autouse=True)
def fewer_trees():
    with small_models():
        yield


@contextmanager
def small_models():
    """These tests check the steps, not the accuracy, so a smaller and faster model is enough."""
    with pytest.MonkeyPatch.context() as patch:
        patch.setitem(train.SETTINGS, "max_iter", 60)
        # Only 12 made-up players per position, so the groups must be allowed to be small.
        patch.setattr(clusters, "SMALLEST_GROUP", 1)
        patch.setattr(clusters, "GROUP_COUNTS", [2, 3])
        yield


@pytest.fixture(scope="module")
def table():
    return made_up_table()


def made_up_table():
    players = valued_players()
    players["player_id"] = np.tile(np.arange(60), 8)
    # All five leagues in every season, as in the real data. The league driver needs each of them.
    players["league"] = np.tile(np.repeat(LEAGUES, 12), 8)
    players.loc[players["year_ending"] == 2026, "player_id"] += 20    # 40 seen before, 20 new
    first, second = players.index[players["year_ending"] == 2026][:2]
    players.loc[[first, second], "player_id"] = [21, 20]    # the saved list must be put in order
    players["name"] = "Player " + players["player_id"].astype(str)
    players.loc[players.index[-2], "name"] = "Łukasz Müller-Öz"
    players["clubs"] = "Real Example"
    players.loc[players.index[-2], "clubs"] = "First FC / Second FC"
    players["birth_date"] = "1999-12-31"
    players["value_date"] = "2026-06-03"
    players.loc[[200, players.index[-1]], "value_eur"] = np.nan    # one in 2021/22, one in 2025/26
    return players


@pytest.fixture(scope="module")
def trained(table):
    return train_and_test(table)


def test_the_model_chosen_in_the_comparison_is_used():
    assert train.KIND == "boosting"
    assert FINAL_SETTINGS == {"max_iter": 400, "max_leaf_nodes": 15}
    assert FINAL_SETTINGS in TRIED["boosting"]
    assert train.TEST_YEAR == 2026


def test_final_model_learns_from_every_earlier_season_only(table, trained):
    model, _ = trained
    earlier = table[(table["year_ending"] < 2026) & table["value_eur"].notna()]
    expected = ValueModel(train.KIND, train.SETTINGS).fit(earlier, table)
    new = table[table["year_ending"] == 2026]
    pd.testing.assert_series_equal(model.predict(new), expected.predict(new))


def test_fair_ranges_come_from_the_same_predictions_as_the_comparison(table, trained):
    # Players without a value still count when measuring what is normal in a season.
    _, report = trained
    past = predict_tuning_years(table, lambda: ValueModel(train.KIND, train.SETTINGS))
    assert report["fair_ranges"] == fair_ranges(table.loc[past.index, "value_eur"], past)


def test_answers_of_the_test_season_change_neither_model_nor_ranges(table, trained):
    model, report = trained
    changed = table.assign(value_eur=table["value_eur"].where(table["year_ending"] < 2026, 5e6))
    other_model, other_report = train_and_test(changed)
    new = table[table["year_ending"] == 2026]
    pd.testing.assert_series_equal(model.predict(new), other_model.predict(new))
    assert report["fair_ranges"] == other_report["fair_ranges"]
    assert report["test"]["errors"] != other_report["test"]["errors"]


def test_errors_are_reported_for_the_model_and_every_baseline(table, trained):
    model, report = trained
    new = table[(table["year_ending"] == 2026) & table["value_eur"].notna()]
    earlier = table[table["year_ending"] < 2026]
    expected = {
        "typical value for position and age": typical_value(earlier, new),
        "repeat last year's value": new["previous_value_eur"].astype(float),
        "repeat mid-season value": new["mid_season_value_eur"].astype(float),
        "model": model.predict(new),
    }
    errors = report["test"]["errors"]
    assert list(errors) == list(expected)
    for name, predicted in expected.items():
        assert errors[name] == pytest.approx(measure_errors(new["value_eur"], predicted))
        bands = report["test"]["errors_by_recorded_value"][name]
        expected_bands = errors_by_band(new["value_eur"], predicted).to_dict("index")
        assert bands == {band: pytest.approx(values) for band, values in expected_bands.items()}
    assert report["test"]["players"] == 59
    assert report["test"]["beats_every_baseline"] is train.beats_baselines(errors)


@pytest.mark.parametrize("column", ["previous_value_eur", "mid_season_value_eur"])
def test_a_model_that_loses_is_reported_as_losing(table, column):
    # The earlier value is made perfect in the test season, so the model cannot beat repeating it.
    perfect = table[column].where(table["year_ending"] < 2026, table["value_eur"].fillna(1e6))
    _, report = train_and_test(table.assign(**{column: perfect}))
    assert report["test"]["beats_every_baseline"] is False


def test_a_player_seen_only_years_ago_was_still_seen_before(table):
    only_2018 = table.copy()
    only_2018.loc[only_2018["year_ending"].between(2019, 2025), "player_id"] += 1000
    _, report = train_and_test(only_2018)
    assert report["test"]["seen_before"]["players"] == 40


def test_nothing_is_saved_when_a_result_is_not_a_number(table, tmp_path):
    all_seen = table.assign(player_id=1)    # no new players, so their average error does not exist
    all_seen.to_csv(tmp_path / "players_table.csv", index=False)
    with pytest.raises(ValueError):
        main(tmp_path)
    assert [file.name for file in tmp_path.iterdir()] == ["players_table.csv"]


def test_each_error_table_is_printed_under_its_own_name(trained, capsys):
    _, report = trained
    train.print_report(report)
    printed = capsys.readouterr().out
    for name, bands in report["test"]["errors_by_recorded_value"].items():
        section = printed.split(f"Errors by recorded value, {name}\n")[1].split("\n\n")[0]
        assert section == pd.DataFrame(bands).T.round(3).to_string()


def test_labels_are_counted_by_recorded_value(trained):
    _, report = trained
    counts = report["test"]["labels"]
    assert sum(counts["all"].values()) == 59
    assert set(counts["all"]) == {"undervalued", "fairly_valued", "overvalued"}
    for label, total in counts["all"].items():
        assert total == sum(band[label] for name, band in counts.items() if name != "all")


def test_labels_by_hand():
    ranges = [{"from_eur": 0, "to_eur": None, "low": 0.5, "high": 2.0, "players": 9}]
    recorded, predicted = pd.Series([1e6, 2e6, 9e6]), pd.Series([4e6, 2e6, 1e6])
    counts = train.count_labels(recorded, predicted, ranges)
    assert counts["all"] == {"undervalued": 1, "fairly_valued": 1, "overvalued": 1}
    assert counts["under €3m"] == {"undervalued": 1, "fairly_valued": 1, "overvalued": 0}
    assert counts["€8m-20m"] == {"undervalued": 0, "fairly_valued": 0, "overvalued": 1}


def test_players_seen_before_and_new_ones_are_reported_apart(trained):
    _, report = trained
    seen, new = report["test"]["seen_before"], report["test"]["new_players"]
    assert (seen["players"], new["players"]) == (40, 19)
    both = (40 * seen["log_error"] + 19 * new["log_error"]) / 59
    assert both == pytest.approx(report["test"]["errors"]["model"]["log_error"])


@pytest.mark.parametrize("model, repeat, typical, passed", [
    ((0.2, 3), (0.4, 5), (0.8, 9), True), ((0.2, 6), (0.4, 5), (0.8, 9), False),
    ((0.5, 3), (0.4, 5), (0.8, 9), False), ((0.2, 3), (0.4, 5), (0.1, 9), False),
])
def test_passing_means_beating_every_baseline_on_both_errors(model, repeat, typical, passed):
    errors = {name: dict(zip(["log_error", "average_error_eur"], pair))
              for name, pair in {"typical": typical, "repeat": repeat, "model": model}.items()}
    assert train.beats_baselines(errors) is passed


def test_a_rehearsal_does_not_look_at_later_seasons(table):
    table = table.copy()
    table.loc[table["year_ending"] == 2025, "player_id"] += 20    # some new players in 2024/25 too
    model, report = train_and_test(table, test_year=2025)
    _, without_2026 = train_and_test(table[table["year_ending"] < 2026], test_year=2025)
    assert report == without_2026
    assert report["test"]["season"] == "2024/25"
    assert max(model.seasons["leagues"].index.get_level_values("year_ending")) == 2025


@pytest.fixture(scope="module")
def saved(table, tmp_path_factory):
    folder = tmp_path_factory.mktemp("artifacts")
    table.to_csv(folder / "players_table.csv", index=False)
    main(folder)
    return folder


def test_command_saves_a_model_that_predicts_the_same(table, trained, saved):
    model, report = trained
    new = table[table["year_ending"] == 2026]
    np.testing.assert_allclose(joblib.load(saved / "value_model.joblib").predict(new), model.predict(new))

    metadata = json.loads((saved / "metadata.json").read_text(encoding="utf-8"))
    assert metadata["versions"]["scikit-learn"] == sklearn.__version__
    assert metadata["model"] == {
        "kind": "boosting", "trained_on": 419,
        "settings": {**train.SETTINGS, "learning_rate": 0.05, "random_state": 0},
    }
    assert metadata["test"]["labels"] == report["test"]["labels"]
    assert "second time" in metadata["test"]["note"]
    assert metadata["test"]["errors"]["model"] == pytest.approx(report["test"]["errors"]["model"])
    for band, expected in zip(metadata["fair_ranges"], report["fair_ranges"], strict=True):
        assert band == pytest.approx(expected)


def test_ranges_the_model_learned_from_are_saved(table, saved):
    """Older values are raised to the latest prices before the model learns from them."""
    learned = restate_prices(table[(table["year_ending"] < 2026) & table["value_eur"].notna()])
    seen = json.loads((saved / "metadata.json").read_text(encoding="utf-8"))["seen"]
    assert set(seen) == set(learned["position"])
    for position, ranges in seen.items():
        rows = learned[learned["position"] == position]
        assert ranges == {
            name: {"low": round(rows[name].min(), 2), "high": round(rows[name].max(), 2)} for name in INPUTS[2:]}


def test_typical_players_come_from_the_seasons_the_model_learned_from(table, saved):
    learned = table[(table["year_ending"] < 2026) & table["value_eur"].notna()]
    typical = json.loads((saved / "metadata.json").read_text(encoding="utf-8"))["typical"]
    assert typical == typical_inputs(learned)


def test_saved_settings_are_read_from_the_trained_model(table, tmp_path, monkeypatch, capsys):
    def with_other_rate(*args, **choices):
        model = ValueModel(*args, **choices)
        model.model.set_params(learning_rate=0.2)
        return model
    monkeypatch.setattr(train, "ValueModel", with_other_rate)
    table.to_csv(tmp_path / "players_table.csv", index=False)
    main(tmp_path)
    metadata = json.loads((tmp_path / "metadata.json").read_text(encoding="utf-8"))
    assert metadata["model"]["settings"]["learning_rate"] == 0.2
    assert "of 10 seeds" in capsys.readouterr().out


def test_running_the_command_again_gives_identical_files(saved):
    files = [saved / name for name in ("metadata.json", "known_players.json", "value_model.joblib", "clusters.joblib")]
    first = [file.read_bytes() for file in files]
    main(saved)
    assert [file.read_bytes() for file in files] == first


@pytest.fixture(scope="module")
def known(saved):
    return json.loads((saved / "known_players.json").read_text(encoding="utf-8"))


def test_every_player_of_the_last_season_is_saved_with_the_exact_inputs(table, known):
    latest = table[table["year_ending"] == 2026]
    assert [player["id"] for player in known] == sorted(latest["player_id"])
    by_id = latest.set_index("player_id")
    for player in known:
        assert list(player["inputs"]) == INPUTS
        assert player["inputs"] == by_id.loc[player["id"], INPUTS].to_dict()
    assert isinstance(known[0]["inputs"]["age"], int)


def test_names_clubs_and_birth_year_are_ready_for_the_search(table, known):
    special = next(player for player in known if player["id"] == table["player_id"].iloc[-2])
    assert special["name"] == "Łukasz Müller-Öz"
    assert special["search_name"] == clean_name("Łukasz Müller-Öz")
    assert special["clubs"] == ["First FC", "Second FC"]
    assert special["birth_year"] == 1999


def test_recorded_value_and_date_or_none(table, known):
    without = [player["id"] for player in known if player["recorded_value"] is None]
    assert without == [table["player_id"].iloc[-1]]
    values = table[table["year_ending"] == 2026].set_index("player_id")["value_eur"]
    for player in known:
        if player["recorded_value"]:
            assert player["recorded_value"] == {"eur": round(values[player["id"]]), "date": "2026-06-03"}


def test_groups_and_style_are_saved_and_can_be_repeated(table, trained, saved, known):
    model, _ = trained
    latest = table[table["year_ending"] == 2026].sort_values("player_id")
    groups = joblib.load(saved / "clusters.joblib")
    expected = assign_groups(latest, model.seasons, groups)
    assert [player["group"] for player in known] == expected["group"].tolist()
    assert [player["near_edge"] for player in known] == expected["near_edge"].tolist()
    style = pd.DataFrame([player["style"] for player in known])
    np.testing.assert_allclose(style[STATS], scale_style(latest, model.seasons))


def test_groups_are_made_without_players_who_have_no_value(table, trained, saved):
    model, _ = trained
    pool = table[(table["year_ending"] == 2026) & table["value_eur"].notna()]
    groups, report = clusters.fit_groups(pool, model.seasons)
    np.testing.assert_allclose(
        joblib.load(saved / "clusters.joblib")["striker"].cluster_centers_, groups["striker"].cluster_centers_)
    metadata = json.loads((saved / "metadata.json").read_text(encoding="utf-8"))
    assert metadata["groups"]["striker"]["group_count"] == report["striker"]["group_count"]
    assert sum(group["size"] for position in metadata["groups"].values() for group in position["groups"]) == 59
