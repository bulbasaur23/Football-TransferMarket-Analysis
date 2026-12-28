"""What the website may send: the 17 inputs, their limits, and a clear message for every mistake."""

import math
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StrictInt, StrictStr, field_validator

from backend.data.build_table import LIMITS

# Each input: its label, its section on the form, and a one-line explanation.
INPUT_TEXT = {
    "position": ("Position", "profile", "The position the player started in most often in the year."),
    "league": ("League", "profile", "The league the player played in. After a move, the one with the most minutes."),
    "age": ("Age", "profile", "Age in whole years after the last league match of the year."),
    "previous_value_eur": ("Last year's market value", "profile",
                           "The player's market value at the start of the year to June, no later than 31 August."),
    "mid_season_value_eur": ("Mid-season market value", "profile",
                             "The player's last market value between September and February."),
    "matches": ("Matches", "profile", "Matches played in these five leagues, including as a substitute."),
    "starts": ("Starts", "profile", "Matches in the starting line-up, in these five leagues."),
    "minutes": ("Minutes played", "profile", "Minutes played in these five leagues. At least 900, or ten full matches."),
    "team_points_per_match": ("Team points per match", "profile",
                              "Average points the team took in the matches this player appeared in."),
    "goals_per_90": ("Goals per 90", "attacking", "Goals for every 90 minutes played, penalties included."),
    "assists_per_90": ("Assists per 90", "attacking", "Assists for every 90 minutes played."),
    "shots_per_90": ("Shots per 90", "attacking", "All shots for every 90 minutes played, penalties included."),
    "shots_on_target_per_90": ("Shots on target per 90", "attacking",
                               "Shots that were goals or needed a save, for every 90 minutes played."),
    "crosses_per_90": ("Crosses per 90", "attacking", "Balls played into the box from wide, for every 90 minutes."),
    "fouls_won_per_90": ("Fouls won per 90", "attacking", "Times the player was fouled, for every 90 minutes."),
    "interceptions_per_90": ("Interceptions per 90", "defending", "Opponent passes cut out, for every 90 minutes."),
    "tackles_won_per_90": ("Tackles won per 90", "defending",
                           "Tackles that won the ball for the team, for every 90 minutes."),
}
CHOICES = {
    "position": {
        "centre_back": "Centre-back", "full_back": "Full-back", "midfielder": "Central or defensive midfielder",
        "winger": "Winger or attacking midfielder", "striker": "Striker"},
    "league": {
        "premier_league": "Premier League", "la_liga": "La Liga", "serie_a": "Serie A",
        "bundesliga": "Bundesliga", "ligue_1": "Ligue 1"},
}
EUROS = ("previous_value_eur", "mid_season_value_eur")
WHOLE_NUMBERS = (*EUROS, "age", "matches", "starts", "minutes")
STEPS = {name: 25_000 if name in EUROS else 1 if name in WHOLE_NUMBERS else 0.01 for name in LIMITS}
SHORT_LEAGUES = ("bundesliga", "ligue_1")    # 34 matches a season instead of 38


def two_decimals(value):
    if round(value, 2) != value:
        raise ValueError("can have at most two decimals.")
    return value


def number(name):
    """Return the type of one slider: a whole number or a decimal, within its limits."""
    low, high = LIMITS[name]
    limits = Field(strict=True, ge=low, le=high)
    if name in WHOLE_NUMBERS:
        return Annotated[int, limits]
    return Annotated[float, limits, Field(allow_inf_nan=False), AfterValidator(two_decimals)]


class Inputs(BaseModel):
    """The 17 inputs.

    An input is checked against the ones above it, so the order matters: shots come before goals.
    Something is only compared with an input that was itself correct.
    """

    model_config = ConfigDict(extra="forbid")

    position: Literal[tuple(CHOICES["position"])]
    league: Literal[tuple(CHOICES["league"])]
    age: number("age")
    previous_value_eur: number("previous_value_eur")
    mid_season_value_eur: number("mid_season_value_eur")
    matches: number("matches")
    starts: number("starts")
    minutes: number("minutes")
    team_points_per_match: number("team_points_per_match")
    shots_per_90: number("shots_per_90")
    shots_on_target_per_90: number("shots_on_target_per_90")
    goals_per_90: number("goals_per_90")
    assists_per_90: number("assists_per_90")
    crosses_per_90: number("crosses_per_90")
    fouls_won_per_90: number("fouls_won_per_90")
    interceptions_per_90: number("interceptions_per_90")
    tackles_won_per_90: number("tackles_won_per_90")

    @field_validator("matches")
    @classmethod
    def check_matches(cls, matches):
        fewest = math.ceil(LIMITS["minutes"][0] / 90)
        if matches < fewest:
            raise ValueError(f"must be at least {fewest}, because at least {LIMITS['minutes'][0]} minutes are needed.")
        return matches

    @field_validator("starts")
    @classmethod
    def check_starts(cls, starts, info):
        matches = info.data.get("matches")
        if matches is not None and starts > matches:
            raise ValueError(f"cannot be more than matches ({matches}).")
        return starts

    @field_validator("minutes")
    @classmethod
    def check_minutes(cls, minutes, info):
        most = {}
        if info.data.get("league") in SHORT_LEAGUES:
            most[34 * 90] = "3,060, because this league has 34 matches."
        if "matches" in info.data:
            most.setdefault(90 * info.data["matches"], f"90 for each match ({90 * info.data['matches']:,}).")
        if most and minutes > min(most):
            raise ValueError(f"cannot be more than {most[min(most)]}")
        return minutes

    @field_validator("shots_on_target_per_90")
    @classmethod
    def check_shots_on_target(cls, on_target, info):
        shots = info.data.get("shots_per_90")
        if shots is not None and on_target > shots:
            raise ValueError(f"cannot be more than shots ({shots:g}).")
        return on_target

    @field_validator("goals_per_90")
    @classmethod
    def check_goals(cls, goals, info):
        on_target = info.data.get("shots_on_target_per_90")
        if on_target is not None and goals > on_target:
            raise ValueError(f"cannot be more than shots on target ({on_target:g}).")
        return goals


class PredictRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    player_id: StrictInt | None = None
    player_name: StrictStr | None = None
    inputs: Inputs


def explain_errors(errors):
    """Turn pydantic's errors into one plain message for each input."""
    messages = {}
    for error in errors:
        # A place such as ("body", "inputs", "age") names an input. A shorter one is about the whole request.
        if len(error["loc"]) > 1 and error["type"] != "json_invalid":
            name = str(error["loc"][-1])
            # The 17 inputs come first, so an unknown field with the same name does not replace their message.
            messages.setdefault(name, explain(name, error))
    return messages


def explain(name, error):
    kind = error["type"]
    if kind == "extra_forbidden":
        return "This input is not accepted."
    if name == "inputs":
        return "The 17 inputs are required."
    if name == "player_id":
        return "Player number must be a whole number."
    if name == "player_name":
        return "Player name must be text."
    label = INPUT_TEXT[name][0]
    if kind == "missing" or error["input"] is None:
        return f"{label} is required."
    if kind == "value_error":
        # "Goals per 90 cannot be more than shots on target" reads better without "per 90".
        reason = str(error["ctx"]["error"])
        return f"{label.removesuffix(' per 90') if reason.startswith('cannot') else label} {reason}"
    if kind in ("greater_than_equal", "less_than_equal"):
        low, high = (f"€{limit:,}" if name in EUROS else f"{limit:,}" for limit in LIMITS[name])
        return f"{label} must be between {low} and {high}."
    if name in CHOICES:
        return f"{label} must be one of the listed choices."
    return f"{label} must be a {'whole ' if name in WHOLE_NUMBERS else ''}number."
