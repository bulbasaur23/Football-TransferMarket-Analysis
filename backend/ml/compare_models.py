"""Compare the baselines and both models on four past seasons. 2025/26 is never used here.

Run from the project folder, after build_data:  python -m backend.ml.compare_models
"""

from itertools import product

import pandas as pd

from backend.build_data import ARTIFACTS
from backend.ml.value_model import ValueModel, errors_by_band, measure_errors, typical_value

TUNING_YEARS = (2022, 2023, 2024, 2025)
SETTINGS = {
    "ridge": [{"alpha": alpha} for alpha in (0.1, 1, 10, 100)],
    "boosting": [{"max_iter": trees, "max_leaf_nodes": leaves} for trees, leaves in product((100, 200, 400), (7, 15))],
}
VERSIONS = {
    "main version": {},
    "without last year's value": {"use_last_year": False},
    "without mid-season value": {"use_mid_season": False},
    "league as yes/no columns": {"league_as": "columns"},
    "without price adjustment": {"adjust_prices": False},
}
# Boosting is harder to explain, so it must cut the error by at least 5%.
NEEDED_CUT = 0.05


def predict_tuning_years(table, make_model, years=TUNING_YEARS):
    """Predict each tuning year with a new model that has seen only the years before it."""
    predictions = []
    for year in years:
        known = table[table["year_ending"] <= year]
        valued = known[known["value_eur"].notna()]
        model = make_model().fit(valued[valued["year_ending"] < year], known)
        predictions.append(model.predict(valued[valued["year_ending"] == year]))
    return pd.concat(predictions)


def errors_by_year(table, predicted):
    actual_by_year = table.loc[predicted.index].groupby("year_ending")["value_eur"]
    return pd.DataFrame({
        year: measure_errors(actual, predicted[actual.index]) for year, actual in actual_by_year
    }).T


def average_errors(table, predicted):
    """Average the errors of the tuning years, so every year counts equally."""
    errors = errors_by_year(table, predicted)
    # Too high in one year must not cancel out too low in another.
    return {**errors.mean(), "average_lean_size": errors["lean"].abs().mean()}


def best_setting(table, kind, settings):
    """Try every setting and return the one with the lowest log error."""
    errors = [average_errors(table, predict_tuning_years(table, lambda: ValueModel(kind, setting)))["log_error"]
              for setting in settings]
    print(f"{kind} settings:", [(setting, round(float(error), 4)) for setting, error in zip(settings, errors)])
    return settings[errors.index(min(errors))]


def choose_model(log_errors):
    """Apply the rule that was fixed before any result was seen."""
    return "boosting" if log_errors["boosting"] <= log_errors["ridge"] * (1 - NEEDED_CUT) else "ridge"


class TypicalValue:
    """Baseline 1 in the shape of a model, so it is tested in exactly the same way."""

    def fit(self, train, table):
        self.train = train
        return self

    def predict(self, rows):
        return typical_value(self.train, rows)


class RepeatValue:
    """Baselines 2 and 3: repeat an earlier value of the player."""

    def __init__(self, column):
        self.column = column

    def fit(self, train, table):
        return self

    def predict(self, rows):
        return rows[self.column].astype(float)


BASELINES = {
    "typical value for position and age": TypicalValue,
    "repeat last year's value": lambda: RepeatValue("previous_value_eur"),
    "repeat mid-season value": lambda: RepeatValue("mid_season_value_eur"),
}


def compare(table):
    """Return the average errors, the errors per year, the best settings and the predictions."""
    predictions = {(name, ""): predict_tuning_years(table, baseline) for name, baseline in BASELINES.items()}
    best = {}
    for kind, settings in SETTINGS.items():
        best[kind] = best_setting(table, kind, settings)
        for version, changes in VERSIONS.items():
            predictions[kind, version] = predict_tuning_years(
                table, lambda: ValueModel(kind, best[kind], **changes))

    results = pd.DataFrame({key: average_errors(table, predicted) for key, predicted in predictions.items()}).T
    yearly = pd.concat({key: errors_by_year(table, predicted) for key, predicted in predictions.items()},
                       names=["model", "version", "year_ending"])
    main = {name: predicted for (name, version), predicted in predictions.items() if version in ("", "main version")}
    return results, yearly, best, main


def main():
    table = pd.read_csv(ARTIFACTS / "players_table.csv")
    results, yearly, best, predictions = compare(table)
    shown = results.assign(
        average_error_eur=results["average_error_eur"] / 1e6, middle_error_eur=results["middle_error_eur"] / 1e6)
    print("\nAverage of the four tuning years (errors in € million)\n" + shown.round(4).to_string())
    print("\nLog error in each year\n" + yearly["log_error"].unstack().round(4).to_string())

    chosen = choose_model({kind: results.loc[(kind, "main version"), "log_error"] for kind in SETTINGS})
    print(f"\nChosen by the 5% rule: {chosen} {best[chosen]}")
    for name, predicted in predictions.items():
        actual = table.loc[predicted.index, "value_eur"]
        print(f"\nErrors by recorded value, {name}\n" + errors_by_band(actual, predicted).round(3).to_string())
    yearly.to_csv(ARTIFACTS / "model_comparison.csv", lineterminator="\n")


if __name__ == "__main__":
    main()
