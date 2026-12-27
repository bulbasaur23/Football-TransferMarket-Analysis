"""Turn the 17 inputs into numbers a model can use. Training and the website both use this file."""

import numpy as np
import pandas as pd

POSITIONS = ["centre_back", "full_back", "midfielder", "winger", "striker"]
LEAGUES = ["premier_league", "la_liga", "serie_a", "bundesliga", "ligue_1"]
STATS = [
    "goals_per_90", "assists_per_90", "shots_per_90", "shots_on_target_per_90",
    "crosses_per_90", "fouls_won_per_90", "interceptions_per_90", "tackles_won_per_90",
]
UNSCALED = ["age", "matches", "starts", "minutes", "team_points_per_match"]
INPUTS = [
    "position", "league", "age", "previous_value_eur", "mid_season_value_eur",
    "matches", "starts", "minutes", "team_points_per_match", *STATS,
]


def measure_seasons(table):
    """Measure what is normal in each season. No value from after a season is used here.

    stats: the average and spread of each playing stat, per season and position.
    leagues: how far last year's values in a league are above or below the average player.
    """
    stats = root_stats(table).groupby([table["year_ending"], table["position"]]).agg(["mean", "std"])
    last_year = np.log(table["previous_value_eur"].astype(float))
    average_player = last_year.groupby(table["year_ending"]).mean()
    leagues = last_year.groupby([table["year_ending"], table["league"]]).mean()
    return {"stats": stats, "leagues": leagues.sub(average_player, level="year_ending")}


def make_features(rows, seasons, league_as="number", use_last_year=True, use_mid_season=True):
    """Return one row of numbers for each player."""
    unknown = set(rows["year_ending"]) - set(seasons["leagues"].index.get_level_values("year_ending"))
    if unknown:
        raise ValueError(f"No season measurements for {sorted(unknown)}")
    for column, allowed in {"position": POSITIONS, "league": LEAGUES}.items():
        if not rows[column].isin(allowed).all():
            raise ValueError(f"Unknown {column}: {sorted(map(str, set(rows[column]) - set(allowed)))}")

    features = rows[UNSCALED].astype(float)
    features["age_squared"] = features["age"] ** 2
    # Young players' values grow faster, so an earlier value means more at some ages.
    if use_last_year:
        features["last_year"] = np.log(rows["previous_value_eur"].astype(float))
        features["last_year_x_age"] = features["last_year"] * features["age"]
    if use_mid_season:
        features["mid_season"] = np.log(rows["mid_season_value_eur"].astype(float))
        features["mid_season_x_age"] = features["mid_season"] * features["age"]

    # How unusual is each stat for this position and season? 0 is average, 1 is clearly above.
    normal = seasons["stats"].reindex(pd.MultiIndex.from_frame(rows[["year_ending", "position"]]))
    for stat, roots in root_stats(rows).items():
        features[stat] = (roots - normal[stat, "mean"].to_numpy()) / normal[stat, "std"].to_numpy()

    for position in POSITIONS:
        features[f"position_{position}"] = (rows["position"] == position).astype(float)
    if league_as == "number":
        league_seasons = pd.MultiIndex.from_frame(rows[["year_ending", "league"]])
        features["league"] = seasons["leagues"].reindex(league_seasons).to_numpy()
    else:
        for league in LEAGUES:
            features[f"league_{league}"] = (rows["league"] == league).astype(float)

    # Boosting would quietly accept a blank and still predict something.
    wrong = features.columns[~np.isfinite(features).all()]
    if len(wrong) > 0:
        raise ValueError(f"Not a usable number in {list(wrong)}")
    return features


def root_stats(rows):
    """Square roots calm the few extreme values that stats such as goals have."""
    return np.sqrt(rows[STATS].astype(float))
