"""The model that predicts market value, the simple baselines it must beat, and the error measures."""

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from backend.ml.features import make_features, measure_seasons

# Upper ages of the groups: up to 20, 21-23, 24-26, 27-29, 30 and older.
AGE_GROUPS = [0, 20, 23, 26, 29, 100]
VALUE_BANDS = {
    "under €3m": 0, "€3m-8m": 3e6, "€8m-20m": 8e6, "€20m-50m": 20e6, "€50m and over": 50e6,
}


class ValueModel:
    """Predicts a player's value in euros.

    Inside, it learns the logarithm of the value, so half and double count as equally wrong.
    """

    def __init__(self, kind, settings, adjust_prices=True, **feature_choices):
        if kind == "ridge":
            self.model = make_pipeline(StandardScaler(), Ridge(**settings))
        elif kind == "boosting":
            # By default scikit-learn stops early from 10,000 rows on, which only the final model has.
            self.model = HistGradientBoostingRegressor(
                learning_rate=0.05, early_stopping=False, random_state=0, **settings)
        else:
            raise ValueError(f"Unknown kind of model: {kind}")
        # Passed on to make_features, for example use_last_year=False.
        self.feature_choices = feature_choices
        self.adjust_prices = adjust_prices

    def fit(self, train, table):
        """Learn from the training rows. The whole table is used only to measure each season."""
        self.seasons = measure_seasons(table)
        if self.adjust_prices:
            train = restate_prices(train)
        features = make_features(train, self.seasons, **self.feature_choices)
        self.model.fit(features, np.log(train["value_eur"].astype(float)))
        return self

    def predict(self, rows):
        """Return the predicted value in euros."""
        features = make_features(rows, self.seasons, **self.feature_choices)
        return pd.Series(np.exp(self.model.predict(features)), index=rows.index)


def restate_prices(rows):
    """Multiply older values so that every season has the middle value of the latest one."""
    middle = rows.groupby("year_ending")["value_eur"].median()
    factor = rows["year_ending"].map(middle.iloc[-1] / middle)
    values = ["value_eur", "previous_value_eur", "mid_season_value_eur"]
    return rows.assign(**{column: rows[column] * factor for column in values})


def typical_value(train, rows):
    """Baseline 1: the middle value of players with the same position and age group."""
    def groups(players):
        return players[["position"]].assign(age_group=pd.cut(players["age"], AGE_GROUPS, labels=False))
    by_group = train.assign(**groups(train)).groupby(["position", "age_group"])["value_eur"].median()
    typical = pd.Series(by_group.reindex(pd.MultiIndex.from_frame(groups(rows))).to_numpy(), index=rows.index)
    # Without anyone in that age group, use everyone in the position.
    return typical.fillna(rows["position"].map(train.groupby("position")["value_eur"].median()))


def measure_errors(actual, predicted):
    """Compare recorded and predicted values. Lean is below 0 when predictions are too low."""
    miss = (predicted - actual).abs()
    log_miss = np.log(predicted.astype(float)) - np.log(actual.astype(float))
    return {
        "log_error": log_miss.abs().mean(),
        "average_error_eur": miss.mean(),
        "middle_error_eur": miss.median(),
        "typical_percent": (miss / actual).median() * 100,
        "lean": log_miss.mean(),
    }


def errors_by_band(actual, predicted):
    """Return the errors for cheap to expensive players, by their recorded value."""
    edges = [*VALUE_BANDS.values(), np.inf]
    bands = pd.cut(actual, edges, right=False, labels=list(VALUE_BANDS))
    return pd.DataFrame({
        band: {"players": len(rows), **measure_errors(rows, predicted[rows.index])}
        for band, rows in actual.groupby(bands, observed=True)
    }).T
