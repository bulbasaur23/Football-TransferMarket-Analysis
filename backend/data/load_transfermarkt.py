"""Read what we need from the Transfermarkt DuckDB file. It is only ever opened read-only."""

from pathlib import Path

import duckdb

from backend.data.load_stats import RAW_DATA

TRANSFERMARKT_FILE = RAW_DATA / "04_transfermarkt" / "transfermarkt-datasets.duckdb"

LEAGUE_CODES = {
    "GB1": "premier_league", "ES1": "la_liga", "IT1": "serie_a", "L1": "bundesliga", "FR1": "ligue_1",
}

# Everyone who appears in a league match record or line-up. Both tables are needed:
# appearances has the minutes, but it misses some players for a whole season.
# Season 2017 means 2017/18. games stores game_id as text, the other tables as a number.
SQUADS_QUERY = """
    with seen as (
        select game_id, player_id, player_club_id as club_id, minutes_played from appearances
        union all
        select game_id, player_id, club_id, null from game_lineups
    )
    select
        cast(games.season as integer) + 1 as year_ending,
        games.competition_id as league,
        seen.club_id,
        min(case when seen.club_id = games.home_club_id
            then games.home_club_name else games.away_club_name end) as tm_club,
        seen.player_id,
        min(nullif(players.name, '')) as tm_name,
        min(year(players.date_of_birth)) as tm_birth_year,
        sum(seen.minutes_played) as tm_minutes
    from seen
    join games on cast(games.game_id as integer) = seen.game_id
    left join players on players.player_id = seen.player_id
    where games.competition_id in ('GB1', 'ES1', 'IT1', 'L1', 'FR1')
        and games.season between '2017' and '2025'
    group by all
    order by year_ending, club_id, seen.player_id
"""


def load_squads(file=TRANSFERMARKT_FILE):
    """Return one row per player, club and year, for the five leagues from 2017/18 to 2025/26."""
    file = Path(file)
    if not file.exists():
        raise FileNotFoundError(f"Transfermarkt file not found: {file}")
    with duckdb.connect(str(file), read_only=True) as db:
        for table in ["appearances", "game_lineups"]:
            check_every_row_has_a_game(db, table)
        squads = db.execute(SQUADS_QUERY).df()
    squads["league"] = squads["league"].map(LEAGUE_CODES)
    # Int64 (capital I) is the pandas whole-number type that can also hold blanks.
    return squads.astype({"tm_birth_year": "Int64", "tm_minutes": "Int64"})


def check_every_row_has_a_game(db, table):
    """A join drops rows without a partner silently, so look for them first."""
    lost = db.execute(f"""
        select count(*) from {table}
        where game_id not in (select cast(game_id as integer) from games)
    """).fetchone()[0]
    if lost > 0:
        raise ValueError(f"{lost} rows in {table} have no match in games")
