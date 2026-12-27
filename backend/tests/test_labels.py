"""Tests for the fair ranges and the undervalued and overvalued labels."""

import numpy as np
import pandas as pd
import pytest

from backend.ml.labels import fair_ranges, give_label

RANGES = [
    {"from_eur": 0, "to_eur": 3e6, "low": 0.5, "high": 2.0, "players": 9},
    {"from_eur": 3e6, "to_eur": None, "low": 0.8, "high": 1.25, "players": 9},
]


def test_range_holds_the_middle_68_percent_of_past_players():
    ratios = np.linspace(0.5, 1.5, 101)    # 16% of the way is 0.66 and 84% is 1.34
    predicted = pd.Series(np.full(101, 1e6))
    ranges = fair_ranges(predicted * ratios, predicted)
    assert len(ranges) == 1
    assert ranges[0]["low"] == pytest.approx(0.66)
    assert ranges[0]["high"] == pytest.approx(1.34)
    assert ranges[0]["players"] == 101


def test_bands_use_the_predicted_value_and_include_their_lower_limit():
    predicted = pd.Series([1e6, 2.9e6, 3e6, 8e6, 19e6, 20e6, 90e6])
    ranges = fair_ranges(predicted * 100, predicted)
    assert [(band["from_eur"], band["to_eur"], band["players"]) for band in ranges] == [
        (0, 3e6, 2), (3e6, 8e6, 1), (8e6, 20e6, 2), (20e6, None, 2)]


@pytest.mark.parametrize("recorded, predicted, expected", [
    (0.9e6, 2e6, "undervalued"), (1e6, 2e6, "fairly_valued"), (4e6, 2e6, "fairly_valued"), (4.1e6, 2e6, "overvalued"),
    (7.9e6, 10e6, "undervalued"), (12.5e6, 10e6, "fairly_valued"), (12.6e6, 10e6, "overvalued"),
    (2.3e6, 3e6, "undervalued"),    # exactly 3 million belongs to the second band
])
def test_label_compares_the_recorded_value_with_the_range(recorded, predicted, expected):
    assert give_label(recorded, predicted, RANGES) == expected


@pytest.mark.parametrize("recorded, predicted", [(np.nan, 1e6), (1e6, np.nan), (1e6, -1)])
def test_no_label_without_two_usable_values(recorded, predicted):
    with pytest.raises(ValueError, match="value"):
        give_label(recorded, predicted, RANGES)
