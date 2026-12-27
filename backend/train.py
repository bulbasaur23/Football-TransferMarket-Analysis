"""Command 2: train and test the final value model, group the players by style, and save the results.

Run from the project folder, after build_data:  python -m backend.train
"""

import json

import joblib
import pandas as pd
import sklearn

from backend.build_data import ARTIFACTS
from backend.data.match_players import clean_name
from backend.ml.clusters import SEEDS, assign_groups, fit_groups, scale_style
from backend.ml.compare_models import BASELINES, TUNING_YEARS, predict_tuning_years
from backend.ml.explain import typical_inputs
from backend.ml.features import INPUTS
from backend.ml.labels import LABELS, fair_ranges, give_label
from backend.ml.value_model import VALUE_BANDS, ValueModel, errors_by_band, measure_errors, restate_prices

# Chosen by backend.ml.compare_models on 2021/22 to 2024/25. The test season plays no part in it.
KIND = "boosting"
SETTINGS = {"max_iter": 400, "max_leaf_nodes": 15}
TEST_YEAR = 2026    # season 2025/26
TEST_NOTE = ("2025/26 is scored for the second time. The first time was before the mid-season value "
             "became an input, so this is not a completely fresh test.")


def train_and_test(table, test_year=TEST_YEAR):
    """Return the final model and a report. Values of the test season are only used to measure errors."""
    table = table[table["year_ending"] <= test_year]
    valued = table[table["value_eur"].notna()]
    train, test = valued[valued["year_ending"] < test_year], valued[valued["year_ending"] == test_year]

    past_years = [year for year in TUNING_YEARS if year < test_year]
    past = predict_tuning_years(table, lambda: ValueModel(KIND, SETTINGS), past_years)
    ranges = fair_ranges(train.loc[past.index, "value_eur"], past)

    model = ValueModel(KIND, SETTINGS).fit(train, table)
    predictions = {name: baseline().fit(train, table).predict(test) for name, baseline in BASELINES.items()}
    predictions["model"] = model.predict(test)
    return model, {
        "trained_on": len(train),
        "fair_ranges": ranges,
        "seen": seen_ranges(train),
        "typical": typical_inputs(train),
        "test": report_test(train, test, predictions, ranges),
    }


def seen_ranges(train):
    """Return the lowest and highest number of each input the model learned from, for each position."""
    train = restate_prices(train)    # the model learns from older values at the latest prices
    numbers = [name for name in INPUTS if name not in ("position", "league")]
    return {
        position: {name: {"low": round(rows[name].min().item(), 2), "high": round(rows[name].max().item(), 2)}
                   for name in numbers}
        for position, rows in train.groupby("position")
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
        "beats_every_baseline": beats_baselines(errors),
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


def list_known_players(latest, seasons, groups):
    """Return everything the website needs about each player of the last season."""
    latest = latest.sort_values("player_id").reset_index(drop=True)
    found, style = assign_groups(latest, seasons, groups), scale_style(latest, seasons)
    players = []
    for number, player in enumerate(latest.to_dict("records")):
        has_value = pd.notna(player["value_eur"])
        players.append({
            "id": player["player_id"],
            "name": player["name"],
            "search_name": clean_name(player["name"]),
            "clubs": player["clubs"].split(" / "),
            "birth_year": int(player["birth_date"][:4]),
            "inputs": {name: player[name] for name in INPUTS},
            "recorded_value": {"eur": round(player["value_eur"]), "date": player["value_date"]} if has_value else None,
            "group": int(found["group"][number]),
            "near_edge": bool(found["near_edge"][number]),
            "style": style.loc[number].to_dict(),
        })
    return players


def main(folder=ARTIFACTS):
    table = pd.read_csv(folder / "players_table.csv")
    model, report = train_and_test(table)
    latest = table[table["year_ending"] == TEST_YEAR]
    # Players without a recorded value get a group, but are never recommended.
    groups, group_report = fit_groups(latest[latest["value_eur"].notna()], model.seasons)
    known_players = list_known_players(latest, model.seasons, groups)

    used = model.model.get_params()
    settings = {name: used[name] for name in ("max_iter", "max_leaf_nodes", "learning_rate", "random_state")}
    metadata = {
        "versions": {"scikit-learn": sklearn.__version__, "pandas": pd.__version__},
        "model": {"kind": KIND, "settings": settings, "trained_on": report["trained_on"]},
        "fair_ranges": report["fair_ranges"],
        "seen": report["seen"],
        "typical": report["typical"],
        "test": {"note": TEST_NOTE, **report["test"]},
        "groups": group_report,
    }
    # A blank result is an error here, before anything is saved.
    texts = {name: json.dumps(content, indent=2, ensure_ascii=False, allow_nan=False)
             for name, content in {"metadata.json": metadata, "known_players.json": known_players}.items()}
    for name, text in texts.items():
        (folder / name).write_text(text, encoding="utf-8", newline="\n")
    joblib.dump(model, folder / "value_model.joblib")
    joblib.dump(groups, folder / "clusters.joblib")
    print(TEST_NOTE)
    print_report(report)
    print_groups(group_report)
    print(f"\nSaved {', '.join(texts)}, value_model.joblib and clusters.joblib in {folder}")


def print_groups(report):
    for position, choice in report.items():
        print(f"\nPlaying style groups, {position}: {choice['group_count']} "
              f"(same choice with {choice['seeds_with_same_choice']} of {len(SEEDS)} seeds, "
              f"lowest agreement {choice['lowest_agreement']:.2f})")
        print(pd.DataFrame(choice["tried"]).round(3).to_string(index=False))
        for group in choice["groups"]:
            print(f"  {group['size']} players: {group['description']}")


def print_report(report):
    test = report["test"]
    print(f"Trained on {report['trained_on']} rows, tested on {test['players']} players of {test['season']}")
    print("\nErrors\n" + pd.DataFrame(test["errors"]).T.round(3).to_string())
    print(f"Beats every baseline: {test['beats_every_baseline']}")
    for name, bands in test["errors_by_recorded_value"].items():
        print(f"\nErrors by recorded value, {name}\n" + pd.DataFrame(bands).T.round(3).to_string())
    print("\nPlayers seen in earlier seasons, and new ones\n"
          + pd.DataFrame({name: test[name] for name in ("seen_before", "new_players")}).T.round(3).to_string())
    print("\nFair ranges (recorded value divided by predicted value)\n"
          + pd.DataFrame(report["fair_ranges"]).round(3).to_string(index=False))
    print("\nLabels by recorded value\n" + pd.DataFrame(test["labels"]).T.to_string())


if __name__ == "__main__":
    main()
