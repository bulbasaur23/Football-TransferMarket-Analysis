"""Command 1: build the clean table from the raw files.

Run from the project folder:  python -m backend.build_data
"""

from pathlib import Path

import pandas as pd

from backend.data.build_table import build_table
from backend.data.load_stats import load_stats
from backend.data.load_transfermarkt import (
    load_player_details, load_season_ends, load_squads, load_starts, load_values,
)
from backend.data.match_players import load_nicknames, match_players

ARTIFACTS = Path(__file__).resolve().parents[1] / "artifacts"


def main(folder=ARTIFACTS):
    stats, summary = load_stats()
    matched = match_players(stats, load_squads(), load_nicknames())
    table, left_out = build_table(matched, load_season_ends(), load_values(), load_starts(), load_player_details())

    folder.mkdir(parents=True, exist_ok=True)
    table.to_csv(folder / "players_table.csv", index=False, lineterminator="\n")
    left_out.to_csv(folder / "left_out.csv", index=False, lineterminator="\n")
    print_report(summary, matched, table, left_out)
    print(f"\nSaved players_table.csv and left_out.csv in {folder}")


def print_report(summary, matched, table, left_out):
    print("Rows read from each stats file")
    print(pd.DataFrame(summary).T.to_string())
    print("\nHow stats rows were matched to Transfermarkt")
    print(matched["match"].fillna("no match").value_counts().to_string(header=False))
    print("\nPlayers in the final table (900+ minutes, one row per year)")
    years = table.groupby("year_ending")
    print(pd.DataFrame({"players": years.size(), "with a value": years["value_eur"].count()}).to_string())
    print(f"Total: {len(table)}")
    print("\nLeft out, listed in left_out.csv")
    print(left_out["reason"].value_counts().to_string(header=False))


if __name__ == "__main__":
    main()
