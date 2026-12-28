"""Tests for the backend: the player list, the input checks and the error messages."""

import json

import pytest
from fastapi.testclient import TestClient

from backend.api.main import create_app
from backend.api.schemas import PredictRequest
from backend.build_data import ARTIFACTS
from backend.data.build_table import LIMITS
from backend.ml.features import INPUTS, LEAGUES, POSITIONS, STATS

GOOD = {
    "position": "striker", "league": "serie_a", "age": 27,
    "previous_value_eur": 16_000_000, "mid_season_value_eur": 17_000_000,
    "matches": 29, "starts": 24, "minutes": 2140, "team_points_per_match": 1.52,
    "goals_per_90": 0.46, "assists_per_90": 0.13, "shots_per_90": 2.57, "shots_on_target_per_90": 1.05,
    "crosses_per_90": 0.59, "fouls_won_per_90": 1.26, "interceptions_per_90": 0.25, "tackles_won_per_90": 0.38,
}
LARGEST = {name: high for name, (low, high) in LIMITS.items()}
SMALLEST = {name: low for name, (low, high) in LIMITS.items()}
SECRET = 98_765_432


def known(number, name, **changes):
    return {
        "id": number, "name": name, "search_name": name.lower(), "clubs": ["First FC", "Second FC"],
        "birth_year": 1998, "inputs": {**GOOD, **changes}, "recorded_value": {"eur": SECRET, "date": "2026-06-03"},
        "group": 1, "near_edge": True, "style": {stat: 0.123 for stat in STATS},
    }


PLAYERS = [
    known(3, "Zed", age=20), known(1, "Abe", age=24), known(2, "Moe", age=28),
    known(4, "Ben", age=36, position="winger"),
]


@pytest.fixture
def app(files):
    (files / "known_players.json").write_text(json.dumps(PLAYERS), encoding="utf-8")
    app = create_app(files)

    # Uses the same checks as /api/predict, but shows what came through, and crashes for one name.
    @app.post("/check")
    def check(request: PredictRequest):
        if request.player_name == "crash":
            raise RuntimeError(f"secret {SECRET}")
        return request

    return app


@pytest.fixture
def client(app):
    with TestClient(app, raise_server_exceptions=False) as client:
        yield client


def send(client, **changes):
    return client.post("/check", json={"inputs": {**GOOD, **changes}})


def fields(response):
    """Return the messages, after checking that the error has the agreed shape."""
    assert response.status_code == 422
    error = response.json()["error"]
    assert set(response.json()) == {"error"} and set(error) == {"code", "message", "fields"}
    assert error["code"] == "validation_error"
    return error["fields"]


# Players


def test_health(client):
    assert client.get("/api/health").json() == {"status": "ok"}


def test_player_list_holds_only_what_the_search_needs_in_name_order(client):
    players = client.get("/api/players").json()
    assert [player["name"] for player in players] == ["Abe", "Ben", "Moe", "Zed"]
    assert players[0] == {
        "id": 1, "name": "Abe", "search_name": "abe", "clubs": ["First FC", "Second FC"],
        "birth_year": 1998, "position": "striker"}


def test_one_player_gives_the_17_inputs(client):
    assert client.get("/api/players/3").json() == {
        "id": 3, "name": "Zed", "clubs": ["First FC", "Second FC"], "period": "Year to June 2026",
        "inputs": {**GOOD, "age": 20}}


def test_recorded_value_is_never_sent(client):
    addresses = ["/api/players", "/api/options", *(f"/api/players/{player['id']}" for player in PLAYERS)]
    for address in addresses:
        response = client.get(address)
        assert response.status_code == 200
        for hidden in (str(SECRET), "2026-06-03", "recorded", "near_edge", "0.123"):
            assert hidden not in response.text


def test_unknown_player(client):
    response = client.get("/api/players/99")
    assert response.status_code == 404
    assert response.json() == {"error": {
        "code": "player_not_found", "message": "This player is not in our list.", "fields": {}}}


def test_player_number_must_be_a_number(client):
    assert fields(client.get("/api/players/abe")) == {"player_id": "Player number must be a whole number."}


def test_missing_player_file_says_what_to_run(tmp_path):
    with pytest.raises(RuntimeError, match="python -m backend.train"):
        with TestClient(create_app(tmp_path)):
            pass


# Options


def test_options_describe_every_input_in_form_order(client):
    options = client.get("/api/options").json()
    assert options["period"] == "Year to June 2026"
    assert [item["key"] for item in options["inputs"]] == INPUTS
    assert all(item["label"] and item["help"] for item in options["inputs"])
    assert not any("season" in item["help"] for item in options["inputs"])
    sections = {}
    for item in options["inputs"]:
        sections.setdefault(item["section"], []).append(item["key"])
    assert sections == {"profile": INPUTS[:9], "attacking": STATS[:6], "defending": STATS[6:]}


def test_options_dropdowns(client):
    items = {item["key"]: item for item in client.get("/api/options").json()["inputs"]}
    choices = {key: [(choice["value"], choice["label"]) for choice in items[key]["choices"]]
               for key in ("position", "league")}
    assert choices == {
        "position": [
            ("centre_back", "Centre-back"), ("full_back", "Full-back"),
            ("midfielder", "Central or defensive midfielder"), ("winger", "Winger or attacking midfielder"),
            ("striker", "Striker")],
        "league": [
            ("premier_league", "Premier League"), ("la_liga", "La Liga"), ("serie_a", "Serie A"),
            ("bundesliga", "Bundesliga"), ("ligue_1", "Ligue 1")]}
    assert [value for value, _ in choices["position"]] == POSITIONS
    assert [value for value, _ in choices["league"]] == LEAGUES


def test_options_sliders_use_the_limits_of_the_table(client):
    items = {item["key"]: item for item in client.get("/api/options").json()["inputs"]}
    assert {key: (items[key]["min"], items[key]["max"]) for key in LIMITS} == LIMITS
    steps = {key: items[key]["step"] for key in LIMITS}
    assert steps["previous_value_eur"] == steps["mid_season_value_eur"] == 25_000
    assert steps["age"] == steps["matches"] == steps["starts"] == steps["minutes"] == 1
    assert {steps[key] for key in ("team_points_per_match", *STATS)} == {0.01}


def test_typical_range_is_the_middle_half_for_each_position(client):
    ages = {item["key"]: item for item in client.get("/api/options").json()["inputs"]}["age"]["typical"]
    assert ages["striker"] == {"low": 22, "high": 26}    # ages 20, 24 and 28
    assert ages["winger"] == {"low": 36, "high": 36}
    assert ages["all"] == {"low": 23, "high": 30}        # ages 20, 24, 28 and 36
    assert "centre_back" not in ages                     # nobody to measure


def test_typical_range_is_rounded_to_the_step(files):
    values = [(0.11, 4_100_000), (0.12, 4_200_000), (0.16, 4_390_000), (0.20, 4_500_000)]
    players = [known(number, "A", crosses_per_90=crosses, previous_value_eur=value)
               for number, (crosses, value) in enumerate(values)]
    (files / "known_players.json").write_text(json.dumps(players), encoding="utf-8")
    with TestClient(create_app(files)) as client:
        items = {item["key"]: item for item in client.get("/api/options").json()["inputs"]}
    assert items["crosses_per_90"]["typical"]["all"] == {"low": 0.12, "high": 0.17}    # exactly 0.1175 and 0.17
    assert items["previous_value_eur"]["typical"]["all"] == {
        "low": 4_175_000, "high": 4_425_000}    # exactly 4,175,000 and 4,417,500


# Input checks


def test_good_inputs_pass_unchanged(client):
    response = send(client)
    assert response.status_code == 200
    assert response.json() == {"player_id": None, "player_name": None, "inputs": GOOD}


@pytest.mark.parametrize("name", INPUTS)
def test_every_input_is_required(client, name):
    without = {key: value for key, value in GOOD.items() if key != name}
    missing = fields(client.post("/check", json={"inputs": without}))
    empty = fields(send(client, **{name: None}))
    assert set(missing) == {name} and missing == empty
    assert missing[name].endswith("is required.")


@pytest.mark.parametrize("name", LIMITS)
def test_limits(client, name):
    step = 1 if isinstance(GOOD[name], int) else 0.01
    for value in (SMALLEST[name] - step, LARGEST[name] + step):
        assert "must be between" in fields(send(client, **{name: round(value, 2)}))[name]
    for limits in (SMALLEST, LARGEST):
        response = send(client, **{name: limits[name]})
        assert response.status_code == 200 or "must be between" not in fields(response).get(name, "")


def test_both_ends_of_every_limit_can_be_sent_together(client):
    smallest = {**SMALLEST, "matches": 10}
    largest = {**LARGEST, "shots_on_target_per_90": 3.1, "goals_per_90": 1.6}
    assert send(client, **smallest).status_code == 200
    assert send(client, **largest).status_code == 200


def test_limit_messages_are_easy_to_read(client):
    messages = fields(send(client, age=50, previous_value_eur=1, mid_season_value_eur=1, goals_per_90=9))
    assert messages == {
        "age": "Age must be between 16 and 43.",
        "previous_value_eur": "Last year's market value must be between €25,000 and €200,000,000.",
        "mid_season_value_eur": "Mid-season market value must be between €25,000 and €200,000,000.",
        "goals_per_90": "Goals per 90 must be between 0 and 1.6."}


@pytest.mark.parametrize("name", [name for name in LIMITS if isinstance(GOOD[name], int)])
@pytest.mark.parametrize("value", [20.5, "20", True, [20]])
def test_whole_numbers(client, name, value):
    assert fields(send(client, **{name: value}))[name].endswith("must be a whole number.")


@pytest.mark.parametrize("name", ["team_points_per_match", *STATS])
def test_decimal_numbers(client, name):
    for value in ("1", True, [1]):
        assert fields(send(client, **{name: value}))[name].endswith("must be a number.")
    for value in (0.123, 0.5001):
        assert fields(send(client, **{name: value}))[name].endswith("can have at most two decimals.")


def test_every_two_decimal_number_is_accepted(client):
    """Computers store 0.29 slightly wrong, so a careless check would refuse it."""
    for hundredths in range(0, 301):
        assert send(client, team_points_per_match=hundredths / 100).status_code == 200


@pytest.mark.parametrize("number", ["NaN", "Infinity", "-Infinity", "1e999"])
def test_numbers_that_are_not_real_numbers(client, number):
    for name in ("age", "crosses_per_90"):
        body = json.dumps({"inputs": GOOD}).replace(f'"{name}": {GOOD[name]}', f'"{name}": {number}')
        assert number in body
        response = client.post("/check", content=body, headers={"Content-Type": "application/json"})
        assert set(fields(response)) == {name}


def test_dropdowns_accept_only_their_choices(client):
    messages = fields(send(client, position="goalkeeper", league=5))
    assert messages == {"position": "Position must be one of the listed choices.",
                        "league": "League must be one of the listed choices."}
    for position in POSITIONS:
        assert send(client, position=position).status_code == 200
    for league in LEAGUES:
        assert send(client, league=league).status_code == 200


def test_impossible_combinations(client):
    assert fields(send(client, goals_per_90=1.06)) == {
        "goals_per_90": "Goals cannot be more than shots on target (1.05)."}
    assert fields(send(client, shots_on_target_per_90=2.58)) == {
        "shots_on_target_per_90": "Shots on target cannot be more than shots (2.57)."}
    assert fields(send(client, starts=30)) == {"starts": "Starts cannot be more than matches (29)."}
    assert fields(send(client, matches=24, minutes=2161)) == {
        "minutes": "Minutes played cannot be more than 90 for each match (2,160)."}


def test_too_few_matches_for_the_smallest_number_of_minutes(client):
    """No number of minutes would be right here, so the message must be about the matches."""
    for matches in (1, 9):
        assert fields(send(client, matches=matches, starts=0, minutes=900)) == {
            "matches": "Matches must be at least 10, because at least 900 minutes are needed."}
    assert send(client, matches=10, starts=0, minutes=900).status_code == 200


def test_combinations_allow_equal_numbers(client):
    equal = dict(goals_per_90=1.05, shots_on_target_per_90=1.05, shots_per_90=1.05, starts=24, matches=24, minutes=2160)
    assert send(client, **equal).status_code == 200


def test_shorter_leagues_have_fewer_minutes(client):
    for league in LEAGUES:
        assert send(client, league=league, matches=36, minutes=3060).status_code == 200
        response = send(client, league=league, matches=36, minutes=3061)
        if league in ("bundesliga", "ligue_1"):
            assert fields(response) == {
                "minutes": "Minutes played cannot be more than 3,060, because this league has 34 matches."}
        else:
            assert response.status_code == 200


def test_only_the_strictest_minutes_rule_is_shown(client):
    short = "Minutes played cannot be more than 3,060, because this league has 34 matches."
    assert fields(send(client, league="ligue_1", matches=35, minutes=3151)) == {"minutes": short}
    assert fields(send(client, league="ligue_1", matches=30, minutes=3100)) == {
        "minutes": "Minutes played cannot be more than 90 for each match (2,700)."}
    assert fields(send(client, league="ligue_1", matches=99, minutes=3100))["minutes"] == short


def test_all_problems_are_reported_together(client):
    response = send(client, age=99, league="mls", starts=30, goals_per_90=1.06)
    assert set(fields(response)) == {"age", "league", "starts", "goals_per_90"}
    assert response.json()["error"]["message"] == "Please fix 4 inputs."
    assert send(client, age=99).json()["error"]["message"] == "Please fix 1 input."


def test_a_combination_is_not_judged_against_a_wrong_number(client):
    assert set(fields(send(client, matches=99, starts=38, minutes=3400))) == {"matches"}
    assert set(fields(send(client, shots_per_90=99, league="mls"))) == {"shots_per_90", "league"}


def test_unknown_fields_are_rejected(client):
    assert fields(send(client, market_value_in_eur=5)) == {
        "market_value_in_eur": "This input is not accepted."}
    response = client.post("/check", json={"inputs": GOOD, "recorded_value": 5})
    assert fields(response) == {"recorded_value": "This input is not accepted."}


def test_an_unknown_field_does_not_hide_a_real_mistake(client):
    response = client.post("/check", json={"age": 5, "inputs": {**GOOD, "age": 99}})
    assert fields(response) == {"age": "Age must be between 16 and 43."}


@pytest.mark.parametrize("name", [None, "", "   ", "Nobody Atall", "Jo\u00e3o F\u00e9lix", "x" * 5000])
def test_the_name_never_causes_an_error(client, name):
    assert client.post("/check", json={"player_name": name, "inputs": GOOD}).status_code == 200


def test_player_number_in_a_prediction(client):
    for number in (None, 3, 99):
        assert client.post("/check", json={"player_id": number, "inputs": GOOD}).status_code == 200
    assert set(fields(client.post("/check", json={"player_id": "3", "inputs": GOOD}))) == {"player_id"}


# Errors


@pytest.mark.parametrize("body", ["", "{", "[]", "5", '"text"', "null", b"\xff\xfe\xfa", "[" * 200_000])
def test_unreadable_requests(client, body):
    response = client.post("/check", content=body, headers={"Content-Type": "application/json"})
    assert fields(response) == {}
    assert response.json()["error"]["message"] == "The request could not be read."


def test_missing_inputs_block(client):
    for body in ({}, {"inputs": None}, {"inputs": 5}):
        assert set(fields(client.post("/check", json=body))) == {"inputs"}


def test_wrong_address_or_method_has_the_same_shape(client):
    for response, status in ((client.get("/api/nothing"), 404), (client.post("/api/players"), 405)):
        assert response.status_code == status
        assert response.json()["error"]["code"] == "bad_request" and response.json()["error"]["fields"] == {}


def test_a_wrong_address_says_how_addresses_start(client):
    for address in ("/players/3", "/api/nothing"):
        assert client.get(address).json()["error"]["message"] == (
            "There is nothing at this address. Backend addresses start with /api, for example /api/players.")


def test_the_bare_address_opens_the_docs_page(client):
    response = client.get("/", follow_redirects=False)
    assert response.is_redirect and response.headers["location"] == "/docs"
    assert client.get("/").status_code == 200


def test_a_crash_gives_no_details(client):
    response = client.post("/check", json={"player_name": "crash", "inputs": GOOD})
    assert response.status_code == 500
    assert response.json() == {"error": {
        "code": "server_error", "message": "Something went wrong on the server. Please try again.", "fields": {}}}


# The real players


@pytest.mark.skipif(not (ARTIFACTS / "known_players.json").exists(), reason="run backend.train first")
def test_every_real_player_can_be_loaded_and_sent_back():
    saved = {player["id"]: player for player in json.loads((ARTIFACTS / "known_players.json").read_text("utf-8"))}
    app = create_app()

    @app.post("/check")
    def check(request: PredictRequest):
        return request.inputs

    with TestClient(app) as client:
        listed = client.get("/api/players").json()
        assert len(listed) == len(saved) and {player["id"] for player in listed} == set(saved)
        for number, player in saved.items():
            loaded = client.get(f"/api/players/{number}").json()
            assert set(loaded) == {"id", "name", "clubs", "period", "inputs"}
            response = client.post("/check", json={"player_id": number, "inputs": loaded["inputs"]})
            assert response.status_code == 200, (player["name"], response.text)
            assert response.json() == player["inputs"]
