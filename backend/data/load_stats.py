"""Read the two league stats files and return one clean table.

One row is one player at one club in one year (July to June). A player who
changed clubs during the year has a row for each club. Goalkeepers are removed.
"""

from pathlib import Path

import numpy as np
import pandas as pd

RAW_DATA = Path(__file__).resolve().parents[2] / "data"
OLD_FILE = RAW_DATA / "01_stats_2017_to_2025" / "Top5_League_Players_2017to2024_dataset.csv"
NEW_FILE = RAW_DATA / "02_stats_2025_26" / "players_data-2025_2026.csv"

# Our column name -> (name in the 2017-2025 file, name in the 2025/26 file)
TEXT_COLUMNS = {
    "league": ("league", "Comp"),
    "club": ("team", "Squad"),
    "player": ("player", "Player"),
    "nation": ("nation_", "Nation"),
    "source_position": ("pos_", "Pos"),
}
NUMBER_COLUMNS = {
    "birth_year": ("born_", "Born"),
    "matches": ("Playing Time_MP", "MP"),
    "starts": ("Playing Time_Starts", "Starts"),
    "minutes": ("Playing Time_Min", "Min"),
    "team_points_per_match": ("Team Success_PPM", "PPM"),
    "goals": ("Performance_Gls", "Gls"),
    "assists": ("Performance_Ast", "Ast"),
    "shots": ("Standard_Sh", "Sh"),
    "shots_on_target": ("Standard_SoT", "SoT"),
    "crosses": ("Performance_Crs", "Crs"),
    "fouls_won": ("Performance_Fld", "Fld"),
    "interceptions": ("Performance_Int", "Int"),
    "tackles_won": ("Performance_TklW", "TklW"),
    "yellow_cards": ("Performance_CrdY", "CrdY"),
    "red_cards": ("Performance_CrdR", "CrdR"),
}
# The only number column that is not a whole number.
DECIMAL_COLUMN = "team_points_per_match"

# The years the 2017-2025 file should hold.
OLD_YEARS = range(2018, 2026)

LEAGUES = {
    "ENG-Premier League": "premier_league", "eng Premier League": "premier_league",
    "ESP-La Liga": "la_liga", "es La Liga": "la_liga",
    "ITA-Serie A": "serie_a", "it Serie A": "serie_a",
    "GER-Bundesliga": "bundesliga", "de Bundesliga": "bundesliga",
    "FRA-Ligue 1": "ligue_1", "fr Ligue 1": "ligue_1",
}

# Rows that agree on all four are copies of each other.
SAME_ROW = ["year_ending", "club", "player", "birth_year"]
OUTPUT_COLUMNS = ["year_ending", *TEXT_COLUMNS, *NUMBER_COLUMNS]


def load_stats(old_file=OLD_FILE, new_file=NEW_FILE):
    """Return the clean table, and a summary that counts the removed rows of each file."""
    old, old_counts = clean(read_old_file(old_file))
    new, new_counts = clean(read_new_file(new_file))
    table = pd.concat([old, new], ignore_index=True)
    return table[OUTPUT_COLUMNS], {"2017-2025": old_counts, "2025/26": new_counts}


def read_old_file(path):
    """Read 2017/18 to 2024/25."""
    text_names = {ours: old for ours, (old, _) in TEXT_COLUMNS.items()}
    number_names = {ours: old for ours, (old, _) in NUMBER_COLUMNS.items()}
    number_names |= {
        "season": "season",
        "penalties_scored": "Performance_PK",
        "penalties_taken": "Performance_PKatt",
    }
    table = read_file(path, text_names, number_names, separator=";", decimal=",")
    # Season 2017/18 is written 1718. Its last two digits give the year it ended.
    table["year_ending"] = 2000 + table["season"] % 100
    # A newer download might add 2025/26, which would count those players twice.
    if not table["year_ending"].isin(OLD_YEARS).all():
        raise ValueError(f"{Path(path).name}: unexpected season, only 1718 to 2425 belong here")
    # This file leaves penalties out of shots, but the 2025/26 file includes them.
    table["shots"] += table["penalties_taken"]
    table["shots_on_target"] += table["penalties_scored"]
    return table


def read_new_file(path):
    """Read 2025/26."""
    text_names = {ours: new for ours, (_, new) in TEXT_COLUMNS.items()}
    number_names = {ours: new for ours, (_, new) in NUMBER_COLUMNS.items()}
    table = read_file(path, text_names, number_names, separator=",", decimal=".")
    table["year_ending"] = 2026
    return table


def read_file(path, text_names, number_names, separator, decimal):
    """Read the chosen columns under our names. Anything unexpected is an error."""
    path = Path(path)
    if not path.exists():
        raise FileNotFoundError(f"Stats file not found: {path}")
    # Everything is read as text, so to_numbers can report a bad number instead of hiding it.
    # Only an empty cell counts as blank: pandas would also drop the word "None".
    raw = pd.read_csv(path, sep=separator, dtype=str, keep_default_na=False, na_values=[""])

    names = text_names | number_names
    missing = [name for name in names.values() if name not in raw.columns]
    if missing:
        raise ValueError(f"{path.name}: missing columns {missing}")

    table = pd.DataFrame({ours: raw[theirs] for ours, theirs in names.items()})
    empty = [column for column in table if table[column].isna().all()]
    if empty:
        raise ValueError(f"{path.name}: no values at all in {empty}")
    for column in number_names:
        table[column] = to_numbers(table[column], decimal, path.name)

    unknown = set(table["league"]) - set(LEAGUES)
    if unknown:
        raise ValueError(f"{path.name}: unknown leagues {unknown}")
    table["league"] = table["league"].map(LEAGUES)

    # One file writes "ESP" and the other "es ESP". Keep the code in capitals.
    codes = table["nation"].str.split().str[-1]
    odd = table["nation"][codes.notna() & ~codes.str.fullmatch("[A-Z]{3}", na=False)]
    if len(odd) > 0:
        raise ValueError(f"{path.name}: unexpected nations {odd.unique()[:5].tolist()}")
    table["nation"] = codes
    return table


def to_numbers(text, decimal, file_name):
    """Turn text into numbers. Blanks stay blank, and anything else invalid is an error."""
    numbers = pd.to_numeric(text.str.replace(decimal, ".", regex=False), errors="coerce")
    valid = np.isfinite(numbers) & (numbers >= 0)
    if text.name != DECIMAL_COLUMN:
        valid &= numbers % 1 == 0
    invalid = text[text.notna() & ~valid]
    if len(invalid) > 0:
        raise ValueError(f"{file_name}: invalid numbers in {text.name}: {invalid.unique()[:5].tolist()}")
    # Int64 (capital I) is the pandas whole-number type that can also hold blanks.
    return numbers if text.name == DECIMAL_COLUMN else numbers.astype("Int64")


def clean(table):
    """Merge copies of the same row and remove goalkeepers. Also return the row counts."""
    merged = merge_copies(table)
    # A blank position does not prove that the player is a goalkeeper, so that row stays.
    is_goalkeeper = merged["source_position"] == "GK"
    kept = merged[~is_goalkeeper]
    return kept, {
        "rows_read": len(table),
        "copies_removed": len(table) - len(merged),
        "goalkeepers_removed": int(is_goalkeeper.sum()),
        "rows_kept": len(kept),
    }


def merge_copies(table):
    """Keep one row per player, birth year, club and year.

    Some copies have a blank where another has the value. first() takes the first
    value that is not blank. Two different values would mean the copies disagree.
    groupby also sorts the rows, so the result never depends on their order in the file.
    """
    copies = table.groupby(SAME_ROW, dropna=False)
    disagree = (copies.nunique() > 1).any(axis=1)
    if disagree.any():
        raise ValueError(f"Copies of a row disagree: {disagree[disagree].index[:5].tolist()}")
    return copies.first().reset_index()
