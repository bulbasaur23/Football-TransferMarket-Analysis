"""Read what we need from the Transfermarkt DuckDB file. It is only ever opened read-only."""

from pathlib import Path

import duckdb

from backend.data.load_stats import RAW_DATA

TRANSFERMARKT_FILE = RAW_DATA / "04_transfermarkt" / "transfermarkt-datasets.duckdb"

LEAGUE_CODES = {
    "GB1": "premier_league", "ES1": "la_liga", "IT1": "serie_a", "L1": "bundesliga", "FR1": "ligue_1",
}

# The matches of the five leagues, used by the queries below. Season 2017 means 2017/18.
# games stores game_id as text, the other tables as a number.
LEAGUE_GAMES = """
    with league_games as (
        select * replace (cast(game_id as integer) as game_id),
            cast(season as integer) + 1 as year_ending, competition_id as league
        from games
        where competition_id in ('GB1', 'ES1', 'IT1', 'L1', 'FR1') and season between '2017' and '2025'
    )
"""

# Everyone who appears in a league match record or line-up. Both tables are needed:
# appearances has the minutes, but it misses some players for a whole season.
SQUADS_QUERY = LEAGUE_GAMES + """
    , seen as (
        select game_id, player_id, player_club_id as club_id, minutes_played from appearances
        union all
        select game_id, player_id, club_id, null from game_lineups
    )
    select
        year_ending,
        league,
        seen.club_id,
        min(case when seen.club_id = home_club_id then home_club_name else away_club_name end) as tm_club,
        seen.player_id,
        min(nullif(players.name, '')) as tm_name,
        min(year(players.date_of_birth)) as tm_birth_year,
        sum(seen.minutes_played) as tm_minutes
    from seen
    join league_games on league_games.game_id = seen.game_id
    left join players on players.player_id = seen.player_id
    group by all
    order by year_ending, club_id, seen.player_id
"""


def load_squads(file=TRANSFERMARKT_FILE):
    """Return one row per player, club and year, for the five leagues from 2017/18 to 2025/26."""
    with connect(file) as db:
        for table in ["appearances", "game_lineups"]:
            check_every_row_has_a_game(db, table)
        squads = db.execute(SQUADS_QUERY).df()
    squads["league"] = squads["league"].map(LEAGUE_CODES)
    # Int64 (capital I) is the pandas whole-number type that can also hold blanks.
    return squads.astype({"tm_birth_year": "Int64", "tm_minutes": "Int64"})


def load_season_ends(file=TRANSFERMARKT_FILE):
    """Return the date of the last match of each league and year."""
    with connect(file) as db:
        ends = db.execute(LEAGUE_GAMES + """
            select year_ending, league, max(date) as season_end
            from league_games group by all order by all
        """).df()
    ends["league"] = ends["league"].map(LEAGUE_CODES)
    return ends


def load_starts(file=TRANSFERMARKT_FILE):
    """Return the position of every player in every league match they started."""
    with connect(file) as db:
        return db.execute(LEAGUE_GAMES + """
            select year_ending, player_id, league_games.date, position as line_up_position
            from game_lineups
            join league_games on league_games.game_id = game_lineups.game_id
            where type = 'starting_lineup'
            order by all
        """).df()


def load_values(file=TRANSFERMARKT_FILE):
    """Return every market value ever recorded, with its date. A value of 0 means unknown."""
    with connect(file) as db:
        return db.execute("""
            select player_id, date, market_value_in_eur as value_eur
            from player_valuations where market_value_in_eur > 0 order by all
        """).df()


def load_player_details(file=TRANSFERMARKT_FILE):
    """Return facts that do not change. Today's value and contract must never be read here."""
    with connect(file) as db:
        details = db.execute("""
            select player_id, name, date_of_birth as birth_date, foot, height_in_cm from players
        """).df()
    return details.astype({"height_in_cm": "Int64"})


def connect(file):
    file = Path(file)
    if not file.exists():
        raise FileNotFoundError(f"Transfermarkt file not found: {file}")
    return duckdb.connect(str(file), read_only=True)


def check_every_row_has_a_game(db, table):
    """A join drops rows without a partner silently, so look for them first."""
    lost = db.execute(f"""
        select count(*) from {table}
        where game_id not in (select cast(game_id as integer) from games)
    """).fetchone()[0]
    if lost > 0:
        raise ValueError(f"{lost} rows in {table} have no match in games")
