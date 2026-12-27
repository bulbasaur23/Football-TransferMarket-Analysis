"""Command 2: train the final value model, test it on the last season and save the results.

Run from the project folder, after build_data:  python -m backend.train
"""

import json

import joblib
import pandas as pd
import sklearn

from backend.build_data import ARTIFACTS
from backend.ml.compare_models import TUNING_YEARS, LastYearsValue, TypicalValue, predict_tuning_years
from backend.ml.labels import LABELS, fair_ranges, give_label
from backend.ml.value_model import VALUE_BANDS, ValueModel, errors_by_band, measure_errors

# Chosen by backend.ml.compare_models on 2021/22 to 2024/25, before the test season was used.
KIND = "boosting"
SETTINGS = {"max_iter": 400, "max_leaf_nodes": 15}
TEST_YEAR = 2026    # season 2025/26


def train_and_test(table, test_year=TEST_YEAR):
    """Return the final model and a report. Values of the test season are only used to measure errors."""
    table = table[table["year_ending"] <= test_year]
    valued = table[table["value_eur"].notna()]
    train, test = valued[valued["year_ending"] < test_year], valued[valued["year_ending"] == test_year]

    past_years = [year for year in TUNING_YEARS if year < test_year]
    past = predict_tuning_years(table, lambda: ValueModel(KIND, SETTINGS), past_years)
    ranges = fair_ranges(train.loc[past.index, "value_eur"], past)

    model = ValueModel(KIND, SETTINGS).fit(train, table)
    predictions = {
        "typical value for position and age": TypicalValue().fit(train, table).predict(test),
        "repeat last year's value": LastYearsValue().fit(train, table).predict(test),
        "model": model.predict(test),
    }
    return model, {
        "trained_on": len(train),
        "fair_ranges": ranges,
        "test": report_test(train, test, predictions, ranges),
    }


def report_test(train, test, predictions, ranges):
    recorded, predicted = test["value_eur"], predictions["model"]
    errors = {name: measure_errors(recorded, values) for name, values in predictions.items()}
    seen = test["player_id"].isin(train["player_id"])
    year = int(test["year_ending"].iloc[0])
    return {
        "season": f"{year - 1}/{year % 100}",
        "players": len(test),
        "errors": errors,
        "beats_both_baselines": beats_baselines(errors),
        "errors_by_recorded_value": {
            name: errors_by_band(recorded, values).to_dict("index") for name, values in predictions.items()},
        "seen_before": {"players": int(seen.sum()), **measure_errors(recorded[seen], predicted[seen])},
        "new_players": {"players": int((~seen).sum()), **measure_errors(recorded[~seen], predicted[~seen])},
        "labels": count_labels(recorded, predicted, ranges),
    }


def beats_baselines(errors):
    """The model must have the lowest log error and the lowest average error in euros."""
    return all(
        errors["model"][measure] < other[measure]
        for name, other in errors.items() if name != "model"
        for measure in ("log_error", "average_error_eur")
    )


def count_labels(recorded, predicted, ranges):
    """Count the labels for everyone and for each band of recorded value."""
    labels = pd.Series(
        [give_label(value, guess, ranges) for value, guess in zip(recorded, predicted)], index=recorded.index)
    bands = pd.cut(recorded, [*VALUE_BANDS.values(), float("inf")], right=False, labels=list(VALUE_BANDS))
    groups = {"all": labels, **{band: labels[bands == band] for band in VALUE_BANDS}}
    return {name: {label: int((group == label).sum()) for label in LABELS} for name, group in groups.items()}


def main(folder=ARTIFACTS):
    model, report = train_and_test(pd.read_csv(folder / "players_table.csv"))
    used = model.model.get_params()
    settings = {name: used[name] for name in ("max_iter", "max_leaf_nodes", "learning_rate", "random_state")}
    metadata = {
        "versions": {"scikit-learn": sklearn.__version__, "pandas": pd.__version__},
        "model": {"kind": KIND, "settings": settings, "trained_on": report["trained_on"]},
        "fair_ranges": report["fair_ranges"],
        "test": report["test"],
    }
    # A blank result is an error here, before anything is saved.
    text = json.dumps(metadata, indent=2, ensure_ascii=False, allow_nan=False)
    (folder / "metadata.json").write_text(text, encoding="utf-8", newline="\n")
    joblib.dump(model, folder / "value_model.joblib")
    print_report(report)
    print(f"\nSaved value_model.joblib and metadata.json in {folder}")


def print_report(report):
    test = report["test"]
    print(f"Trained on {report['trained_on']} rows, tested on {test['players']} players of {test['season']}")
    print("\nErrors\n" + pd.DataFrame(test["errors"]).T.round(3).to_string())
    print(f"Beats both baselines: {test['beats_both_baselines']}")
    for name, bands in test["errors_by_recorded_value"].items():
        print(f"\nErrors by recorded value, {name}\n" + pd.DataFrame(bands).T.round(3).to_string())
    print("\nPlayers seen in earlier seasons, and new ones\n"
          + pd.DataFrame({name: test[name] for name in ("seen_before", "new_players")}).T.round(3).to_string())
    print("\nFair ranges (recorded value divided by predicted value)\n"
          + pd.DataFrame(report["fair_ranges"]).round(3).to_string(index=False))
    print("\nLabels by recorded value\n" + pd.DataFrame(test["labels"]).T.to_string())


if __name__ == "__main__":
    main()
