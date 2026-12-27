"""Turn the matched stats into the final table: one row per player per year.

The date rules matter most here. The value to predict comes after the season, so the
stats are already known on that day. Last year's value comes from before the season, and
the mid-season value from September to February, long before the value to predict.
"""

import pandas as pd

PLAYER_YEAR = ["year_ending", "player_id"]
MIN_MINUTES = 900
# Covid moved the end of the 2019/20 season, so most values came too late.
COVID_YEAR = 2020
MIN_MATCH_RATE = 0.99

PLAYING_STATS = [
    "goals", "assists", "shots", "shots_on_target", "crosses", "fouls_won", "interceptions", "tackles_won",
]
TOTALS = ["matches", "starts", "minutes", *PLAYING_STATS, "yellow_cards", "red_cards"]

# The lowest and highest number each slider allows. No real player may fall outside.
LIMITS = {
    "age": (16, 43), "previous_value_eur": (25_000, 200_000_000),
    "mid_season_value_eur": (25_000, 200_000_000),
    "matches": (1, 40), "starts": (0, 38), "minutes": (900, 3420), "team_points_per_match": (0, 3),
    "goals_per_90": (0, 1.6), "assists_per_90": (0, 0.9), "shots_per_90": (0, 7.5),
    "shots_on_target_per_90": (0, 3.1), "crosses_per_90": (0, 13.5), "fouls_won_per_90": (0, 5.5),
    "interceptions_per_90": (0, 4.5), "tackles_won_per_90": (0, 4.2),
}

POSITIONS = {
    "Centre-Back": "centre_back", "Sweeper": "centre_back",
    "Left-Back": "full_back", "Right-Back": "full_back",
    "Defensive Midfield": "midfielder", "Central Midfield": "midfielder",
    "Attacking Midfield": "winger", "Left Midfield": "winger", "Right Midfield": "winger",
    "Left Winger": "winger", "Right Winger": "winger",
    "Centre-Forward": "striker", "Second Striker": "striker",
}
# Goalkeepers are not in this project. The others are too vague to use.
SKIPPED_POSITIONS = {"Goalkeeper", "Defender", "Midfield", "midfield", "Attack", ""}

OUTPUT_COLUMNS = [
    "year_ending", "player_id", "name", "birth_date", "nation", "clubs", "foot", "height_in_cm",
    "yellow_cards", "red_cards", "position", "league", *LIMITS,
    "previous_value_date", "mid_season_value_date", "value_eur", "value_date",
]


def build_table(matched, season_ends, values, starts, details):
    """Return the final table, and a list of the players left out with the reason."""
    check_match_rate(matched)
    check_seasons_are_finished(matched, season_ends)
    table = add_up_clubs(matched.dropna(subset=["player_id"]), season_ends)
    table = table[(table["minutes"] >= MIN_MINUTES) & (table["year_ending"] != COVID_YEAR)]
    table = table.merge(usual_positions(starts), on=PLAYER_YEAR, how="left")
    table = table.merge(details, on="player_id", how="left", validate="many_to_one")
    table = add_values(table, values)
    table["age"] = age_in_years(table)
    for stat in PLAYING_STATS:
        per_90 = table[stat].astype("Float64") * 90 / table["minutes"]
        table[f"{stat}_per_90"] = per_90.round(2)

    table["reason"] = reasons_to_leave_out(table)
    left_out = list_left_out(table, matched)
    table = table[table["reason"].isna()]
    check_limits(table)
    return table[OUTPUT_COLUMNS].sort_values(PLAYER_YEAR, ignore_index=True), left_out


def check_match_rate(matched):
    regular = matched[matched["minutes"] >= MIN_MINUTES]
    rates = regular["player_id"].notna().groupby(regular["year_ending"]).mean()
    for year, rate in rates[rates < MIN_MATCH_RATE].items():
        raise ValueError(f"Year {year}: only {rate:.1%} of regular players have a Transfermarkt match")


def check_seasons_are_finished(matched, season_ends):
    """A half-played season would give values from before its last match."""
    leagues = matched[["year_ending", "league"]].drop_duplicates()
    leagues = leagues[leagues["year_ending"] != COVID_YEAR].merge(season_ends, how="left")
    first_of_may = pd.to_datetime(leagues["year_ending"].astype(str) + "-05-01")
    unfinished = leagues[~(leagues["season_end"] >= first_of_may)]
    if len(unfinished) > 0:
        raise ValueError(f"No finished season for {unfinished[['league', 'year_ending']].values.tolist()}")


def add_up_clubs(rows, season_ends):
    """Combine the clubs of each player in each year into one row."""
    rows = rows.merge(season_ends, on=["year_ending", "league"], how="left", validate="many_to_one")
    rows["league_minutes"] = rows.groupby([*PLAYER_YEAR, "league"])["minutes"].transform("sum")
    # Blank team points are left out of the average, together with their minutes.
    rows["points_minutes"] = rows["minutes"].where(rows["team_points_per_match"].notna())
    rows["points"] = rows["team_points_per_match"] * rows["points_minutes"]

    # The club and league played for most come first.
    rows = rows.sort_values([*PLAYER_YEAR, "league_minutes", "minutes", "club"],
                            ascending=[True, True, False, False, True])
    groups = rows.groupby(PLAYER_YEAR)
    table = groups.agg(
        player=("player", "first"), nation=("nation", "first"), league=("league", "first"),
        clubs=("club", " / ".join), season_end=("season_end", "max"),
        points=("points", "sum"), points_minutes=("points_minutes", "sum"),
    )
    # skipna=False: a blank at one club makes the total blank, not too low.
    table[TOTALS] = groups[TOTALS].sum(skipna=False)
    points_minutes = table["points_minutes"].where(table["points_minutes"] > 0)
    table["team_points_per_match"] = (table["points"] / points_minutes).round(2)
    return table.reset_index()


def usual_positions(starts):
    """Return the position each player started in most often that year. A tie goes to the latest start."""
    unknown = set(starts["line_up_position"].dropna()) - set(POSITIONS) - SKIPPED_POSITIONS
    if unknown:
        raise ValueError(f"Unknown line-up positions: {sorted(unknown)}")
    starts = starts.assign(position=starts["line_up_position"].map(POSITIONS)).dropna(subset=["position"])
    counts = starts.groupby([*PLAYER_YEAR, "position"], as_index=False).agg(
        starts_there=("date", "size"), latest=("date", "max"))
    counts = counts.sort_values(["starts_there", "latest"], ascending=False)
    return counts.drop_duplicates(PLAYER_YEAR)[[*PLAYER_YEAR, "position"]]


def add_values(table, values):
    """Add the value to predict, last year's value and the mid-season value, each with its date."""
    end_of_august = pd.to_datetime(table["year_ending"].astype(str) + "-08-31")
    table = table.assign(
        window_end=end_of_august,
        year_start=end_of_august - pd.DateOffset(years=1),
        too_old=end_of_august - pd.DateOffset(years=2),
        first_of_march=pd.to_datetime(table["year_ending"].astype(str) + "-03-01"),
    )
    limits = ["season_end", "window_end", "year_start", "too_old", "first_of_march"]
    dated = table[[*PLAYER_YEAR, *limits]].merge(values, on="player_id").sort_values("date")

    after = dated[(dated["date"] > dated["season_end"]) & (dated["date"] <= dated["window_end"])]
    before = dated[(dated["date"] > dated["too_old"]) & (dated["date"] <= dated["year_start"])]
    during = dated[(dated["date"] > dated["year_start"]) & (dated["date"] < dated["first_of_march"])]
    first_after = after.drop_duplicates(PLAYER_YEAR, keep="first")
    last_before = before.drop_duplicates(PLAYER_YEAR, keep="last")
    last_during = during.drop_duplicates(PLAYER_YEAR, keep="last")

    for name, found in {"value": first_after, "previous_value": last_before, "mid_season_value": last_during}.items():
        found = found[[*PLAYER_YEAR, "value_eur", "date"]]
        found = found.rename(columns={"value_eur": f"{name}_eur", "date": f"{name}_date"})
        table = table.merge(found, on=PLAYER_YEAR, how="left").astype({f"{name}_eur": "Int64"})
    return table


def age_in_years(table):
    """Age on the day of the value, or on 30 June for a player without one."""
    day = table["value_date"].fillna(pd.to_datetime(table["year_ending"].astype(str) + "-06-30"))
    birth = table["birth_date"]
    before_birthday = (day.dt.month * 100 + day.dt.day) < (birth.dt.month * 100 + birth.dt.day)
    return (day.dt.year - birth.dt.year - before_birthday).astype("Int64")


def reasons_to_leave_out(table):
    """Return the first reason that applies to each row, or a blank."""
    impossible = (
        (table["minutes"] > 90 * table["matches"]) | (table["starts"] > table["matches"])
        | (table["goals"] > table["shots_on_target"]) | (table["shots_on_target"] > table["shots"])
    )
    checks = {
        "no outfield position": table["position"].isna(),
        "no birth date": table["birth_date"].isna(),
        "no value before the year": table["previous_value_eur"].isna(),
        "no value during the season": table["mid_season_value_eur"].isna(),
        "a stat is missing": table[["team_points_per_match", *TOTALS]].isna().any(axis=1),
        "impossible numbers": impossible.fillna(False),
    }
    reasons = pd.Series(pd.NA, index=table.index, dtype="str")
    for reason, applies in checks.items():
        reasons = reasons.mask(reasons.isna() & applies, reason)
    return reasons


def list_left_out(table, matched):
    """List unmatched stats rows and players without all the inputs."""
    unmatched = matched[matched["player_id"].isna()].rename(columns={"club": "clubs"})
    unmatched = unmatched.assign(reason="no Transfermarkt match")
    unusable = table[table["reason"].notna()]
    columns = ["year_ending", "player", "clubs", "minutes", "reason"]
    return pd.concat([unmatched[columns], unusable[columns]]).sort_values(columns, ignore_index=True)


def check_limits(table):
    for column, (low, high) in LIMITS.items():
        outside = table[~table[column].between(low, high)]
        if len(outside) > 0:
            raise ValueError(f"{column} is outside {low} to {high} for {outside['name'].tolist()[:5]}")
