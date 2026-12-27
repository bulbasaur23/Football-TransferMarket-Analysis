"""The numbers behind two charts: "style profile" and "what shaped this prediction"."""

import pandas as pd

from backend.ml.features import INPUTS, LEAGUES, STATS
from backend.ml.value_model import restate_prices

# Inputs that overlap move together. Position is no part, because it decides what is typical.
PARTS = {
    "earlier_values": ["previous_value_eur", "mid_season_value_eur"],
    "age": ["age"],
    "league": ["league"],
    "playing_time": ["matches", "starts", "minutes"],
    "team_points": ["team_points_per_match"],
    "attacking": ["goals_per_90", "assists_per_90", "shots_per_90", "shots_on_target_per_90",
                  "crosses_per_90", "fouls_won_per_90"],
    "defending": ["interceptions_per_90", "tackles_won_per_90"],
}


def typical_inputs(train):
    """Return the middle value of each input, for each position. League is a choice, so it has none."""
    train = restate_prices(train)    # the model learns from older values at the latest prices
    numbers = [name for name in INPUTS if name not in ("position", "league")]
    return train.groupby("position")[numbers].median().round(2).to_dict("index")


def find_drivers(model, row, predicted, typical):
    """Make one part typical, predict again, and return the differences, largest first."""
    changed = []
    for part, names in PARTS.items():
        if part == "league":
            # There is no middle league, so use the middle of the predictions for all five.
            changed += [row.assign(part=part, league=league) for league in LEAGUES]
        else:
            changed.append(row.assign(part=part, **{name: typical[name] for name in names}))
    changed = pd.concat(changed, ignore_index=True)
    predictions = model.predict(changed).groupby(changed["part"], sort=False).median()
    drivers = [
        {"key": part, "typical_prediction_eur": round(value), "effect_eur": round(predicted) - round(value)}
        for part, value in predictions.items()]
    return sorted(drivers, key=lambda driver: -abs(driver["effect_eur"]))


def rank_stats(inputs, everyone):
    """Return the eight playing stats of one player, each with its rank from 0 to 100 within the position."""
    same = everyone[everyone["position"] == inputs["position"]]
    return [{"key": name, "value": inputs[name], "percentile": share_below(inputs[name], same[name])}
            for name in STATS]


def describe_style(inputs, similar, everyone):
    """Rank a player's stats, with the lowest and highest rank among the similar players.

    Each similar player is a list from rank_stats.
    """
    stats = []
    for place, stat in enumerate(rank_stats(inputs, everyone)):
        ranks = [player[place]["percentile"] for player in similar]
        stats.append({**stat, "similar_low": min(ranks, default=None), "similar_high": max(ranks, default=None)})
    return {"pool_size": int((everyone["position"] == inputs["position"]).sum()), "stats": stats}


def share_below(value, others):
    """Return how many percent of the others are lower. Those with the same number count half."""
    return round(100 * float(((others < value) + (others == value) / 2).mean()))
