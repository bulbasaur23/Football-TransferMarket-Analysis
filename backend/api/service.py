"""Answer one prediction: the value, the comparison, the similar players and the numbers for the charts."""

import json

import joblib
import pandas as pd
import sklearn

from backend.api.schemas import EUROS, INPUT_TEXT
from backend.ml.clusters import assign_groups, closest_players, scale_style
from backend.ml.explain import describe_style, find_drivers, rank_stats
from backend.ml.labels import find_range, give_label
from backend.train import TEST_YEAR

FILES = ["known_players.json", "metadata.json", "value_model.joblib", "clusters.joblib"]

# A number counts as far outside when it is beyond the seen range by more than this share of the range.
MARGIN = 0.1
# The model has learned from few players with these values, so its predictions are weak there.
YOUNG, LOW_VALUE_WHEN_YOUNG = 20, 1_000_000
LOW_MID_SEASON_VALUE, HIGH_VALUE = 300_000, 150_000_000
# The closest player to any real player is at most 3.89 away.
FAR_AWAY = 4.0


class Service:
    """Holds the saved models and players, which are read once when the server starts."""

    def __init__(self, folder):
        for name in FILES:
            if not (folder / name).exists():
                raise RuntimeError(f"{folder / name} is missing. Run this first: python -m backend.train")
        self.metadata = json.loads((folder / "metadata.json").read_text(encoding="utf-8"))
        saved_with = self.metadata["versions"]["scikit-learn"]
        if saved_with != sklearn.__version__:
            raise RuntimeError(f"The models were saved with scikit-learn {saved_with}, but this is "
                               f"{sklearn.__version__}. Run this again: python -m backend.train")
        self.model = joblib.load(folder / "value_model.joblib")
        self.groups = joblib.load(folder / "clusters.joblib")
        players = json.loads((folder / "known_players.json").read_text(encoding="utf-8"))
        self.players = {player["id"]: player for player in sorted(players, key=lambda player: player["search_name"])}
        self.everyone = pd.DataFrame([player["inputs"] for player in players])
        # Similar players are shown with their recorded value, so only players who have one can be recommended.
        self.pool = pd.DataFrame([
            {"player_id": player["id"], "position": player["inputs"]["position"], "group": player["group"],
             **player["style"]}
            for player in players if player["recorded_value"]])

    def predict(self, player_id, player_name, inputs):
        row = pd.DataFrame([{**inputs, "year_ending": TEST_YEAR}])
        predicted = float(self.model.predict(row).iloc[0])
        usual = find_range(predicted, self.metadata["fair_ranges"])
        group, similar = self.find_similar(row, leave_out=player_id)
        warnings = [*self.warn_about_inputs(inputs), *warn_about_similar(similar)]
        return {
            "predicted_value_eur": round(predicted),
            "fair_range_eur": {"low": round(predicted * usual["low"]), "high": round(predicted * usual["high"])},
            "comparison": self.compare(player_id, player_name, inputs, predicted),
            "group": group,
            "similar_players": similar,
            "style_profile": describe_style(inputs, [player["stats"] for player in similar], self.everyone),
            "drivers": find_drivers(self.model, row, predicted, self.metadata["typical"][inputs["position"]]),
            "warnings": warnings,
        }

    def compare(self, player_id, player_name, inputs, predicted):
        """Compare with the recorded value, but only for a real player with exactly their real stats.

        In every other case the answer is only a status, so no recorded value can slip out.
        """
        player = self.players.get(player_id)
        if player is None:
            nobody = player_id is None and not (player_name or "").strip()
            return {"status": "no_name" if nobody else "unknown_name"}
        if inputs != player["inputs"]:
            return {"status": "hypothetical"}
        if player["recorded_value"] is None:
            return {"status": "no_recorded_value"}
        recorded = player["recorded_value"]["eur"]
        gap = recorded - round(predicted)
        return {
            "status": "labelled",
            "label": give_label(recorded, predicted, self.metadata["fair_ranges"]),
            "recorded_value_eur": recorded,
            "recorded_date": player["recorded_value"]["date"],
            "gap_eur": gap,
            "gap_percent": round(gap / predicted * 100, 1),
        }

    def find_similar(self, row, leave_out):
        """Return the playing style group and the closest players in it. The chosen player is always left out."""
        position = row["position"].iloc[0]
        found = assign_groups(row, self.model.seasons, self.groups).iloc[0]
        style = scale_style(row, self.model.seasons).iloc[0]
        chosen = pd.Series({"position": position, "group": found["group"], **style})
        closest = closest_players(chosen, self.pool, leave_out)
        similar = [
            {**self.describe_player(self.players[number]), "distance": round(float(distance), 2)}
            for number, distance in zip(closest["player_id"], closest["distance"])]
        saved = self.metadata["groups"][position]["groups"][found["group"]]
        return {
            "size": saved["size"],
            "description": saved["description"],
            # Between two styles only makes sense for someone who is close to a style at all.
            "near_edge": bool(found["near_edge"]) and not is_far_away(similar),
        }, similar

    def describe_player(self, player):
        return {
            "id": player["id"], "name": player["name"], "clubs": player["clubs"],
            "age": player["inputs"]["age"], "league": player["inputs"]["league"],
            "recorded_value": player["recorded_value"], "stats": rank_stats(player["inputs"], self.everyone),
        }

    def warn_about_inputs(self, inputs):
        """Say when the model has learned from few or no players like this one."""
        outside = []
        for name, seen in self.metadata["seen"][inputs["position"]].items():
            margin = MARGIN * (seen["high"] - seen["low"])
            if not seen["low"] - margin <= inputs[name] <= seen["high"] + margin:
                outside.append(name)
        if outside:
            labels = ", ".join(INPUT_TEXT[name][0] for name in outside)
            yield warning("outside_seen_range", outside,
                          "The model has not learned from players in this position with such numbers, "
                          f"so this prediction is less certain: {labels}.")

        low = [name for name in EUROS if inputs[name] < LOW_VALUE_WHEN_YOUNG]
        high = [name for name in EUROS if inputs[name] > HIGH_VALUE]
        if inputs["age"] <= YOUNG and low:
            yield warning("few_examples", ["age", *low],
                          "The model has learned from few players this young with an earlier value "
                          "below €1 million, so this prediction is less certain.")
        elif inputs["mid_season_value_eur"] < LOW_MID_SEASON_VALUE:
            yield warning("few_examples", ["mid_season_value_eur"],
                          "The model has learned from few players with a mid-season value "
                          "below €300,000, so this prediction is less certain.")
        if high:
            yield warning("few_examples", high,
                          "The model has learned from few players with an earlier value "
                          "above €150 million, so this prediction is less certain.")


def is_far_away(similar):
    return not similar or similar[0]["distance"] > FAR_AWAY


def warn_about_similar(similar):
    if is_far_away(similar):
        yield warning("nobody_similar", [],
                      "No real player is really similar to these stats. The players shown are only the closest ones.")


def warning(code, fields, message):
    return {"code": code, "fields": fields, "message": message}
