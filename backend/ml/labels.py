"""Decide whether a recorded value is undervalued, fair or overvalued.

A fair range shows how far recorded values usually are from the prediction. It is measured
on past seasons, separately for cheap and expensive players, because their errors differ.
"""

import math

import pandas as pd

LABELS = ["undervalued", "fairly_valued", "overvalued"]
# Bands use the predicted value, because the recorded value is what is being judged.
BAND_STARTS = [0, 3_000_000, 8_000_000, 20_000_000]
# The middle 68% of past players lies between these two points.
LOW_POINT, HIGH_POINT = 0.16, 0.84


def fair_ranges(recorded, predicted):
    """Return the usual range of recorded value divided by predicted value, for each band."""
    ends = [*BAND_STARTS[1:], None]
    ranges = []
    for start, end in zip(BAND_STARTS, ends):
        in_band = (predicted >= start) & (predicted < (end or math.inf))
        ratios = (recorded / predicted)[in_band]
        if len(ratios) > 0:
            ranges.append({
                "from_eur": start, "to_eur": end,
                "low": float(ratios.quantile(LOW_POINT)), "high": float(ratios.quantile(HIGH_POINT)),
                "players": len(ratios),
            })
    return ranges


def find_range(predicted, ranges):
    """Return the fair range for a predicted value."""
    return [band for band in ranges if predicted >= band["from_eur"]][-1]


def give_label(recorded, predicted, ranges):
    """Label one player. The edges of the range count as fair."""
    if pd.isna(recorded) or not predicted > 0:
        raise ValueError(f"A label needs a recorded and a predicted value, got {recorded} and {predicted}")
    band = find_range(predicted, ranges)
    ratio = recorded / predicted
    if ratio < band["low"]:
        return "undervalued"
    return "overvalued" if ratio > band["high"] else "fairly_valued"
