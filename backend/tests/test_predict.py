"""Tests for the prediction: the five cases, the label, the similar players and the warnings."""

import json

import joblib
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from backend.api.main import create_app
from backend.api.service import Service
from backend.build_data import ARTIFACTS
from backend.data.build_table import LIMITS
from backend.ml.clusters import closest_players
from backend.ml.explain import PARTS, describe_style, rank_stats
from backend.ml.features import INPUTS, LEAGUES, POSITIONS, STATS

SECRET, SECRET_DATE = 98_765_432, "2026-06-17"


def read(folder, name="known_players.json"):
    return json.loads((folder / name).read_text(encoding="utf-8"))


def write(folder, content, name="known_players.json"):
    (folder / name).write_text(json.dumps(content), encoding="utf-8")


def set_recorded(folder, number, value):
    players = read(folder)
    for player in players:
        if player["id"] == number:
            player["recorded_value"] = value
    write(folder, players)


def ask(folder, inputs, **who):
    with TestClient(create_app(folder)) as client:
        response = client.post("/api/predict", json={"inputs": inputs, **who})
    assert response.status_code == 200, response.text
    return response.json()


@pytest.fixture
def player(files):
    """A known player whose recorded value cannot be mistaken for another number."""
    player = read(files)[10]
    set_recorded(files, player["id"], {"eur": SECRET, "date": SECRET_DATE})
    return player


def another(name, value):
    """Return a different allowed value for one input."""
    if name == "position":
        return next(position for position in POSITIONS if position != value)
    if name == "league":
        return next(league for league in LEAGUES if league != value)
    low, high = LIMITS[name]
    step = {"previous_value_eur": 25_000, "mid_season_value_eur": 25_000}.get(name, 1 if isinstance(value, int) else 0.01)
    return round(value - step, 2) if value - step >= low else round(value + step, 2)


def possible(inputs):
    """Make-believe players have random stats. Give one a possible set, with room to change each input a little."""
    return {**inputs, "matches": 30, "starts": 20, "minutes": 2000, "shots_per_90": 2.5,
            "shots_on_target_per_90": 1.5, "goals_per_90": 0.5, "assists_per_90": 0.2,
            "mid_season_value_eur": int(inputs["mid_season_value_eur"])}


@pytest.fixture
def possible_player(files, player):
    players = read(files)
    for saved in players:
        saved["inputs"] = possible(saved["inputs"])
    write(files, players)
    return next(saved for saved in players if saved["id"] == player["id"])


# Prediction


def test_prediction_comes_from_the_saved_model(files, possible_player):
    inputs = possible_player["inputs"]
    model = joblib.load(files / "value_model.joblib")
    expected = model.predict(pd.DataFrame([{**inputs, "year_ending": 2026}])).iloc[0]
    answer = ask(files, inputs)
    assert answer["predicted_value_eur"] == round(expected)
    ranges = [band for band in read(files, "metadata.json")["fair_ranges"] if expected >= band["from_eur"]]
    assert answer["fair_range_eur"] == {
        "low": round(expected * ranges[-1]["low"]), "high": round(expected * ranges[-1]["high"])}


def test_answer_has_exactly_the_agreed_parts(files, possible_player):
    answer = ask(files, possible_player["inputs"])
    assert set(answer) == {
        "predicted_value_eur", "fair_range_eur", "comparison", "group", "similar_players", "style_profile", "drivers",
        "warnings"}
    assert set(answer["group"]) == {"size", "description", "near_edge"}
    assert set(answer["similar_players"][0]) == {
        "id", "name", "clubs", "age", "league", "distance", "recorded_value", "stats"}


def test_same_inputs_give_the_same_prediction_in_every_case(files, possible_player):
    inputs, number = possible_player["inputs"], possible_player["id"]
    answers = [ask(files, inputs, **who) for who in (
        {}, {"player_name": "Nobody"}, {"player_id": 999_999}, {"player_id": number})]
    set_recorded(files, number, None)
    answers.append(ask(files, inputs, player_id=number))
    assert [answer["comparison"]["status"] for answer in answers] == [
        "no_name", "unknown_name", "unknown_name", "labelled", "no_recorded_value"]
    for part in ("predicted_value_eur", "fair_range_eur", "group", "drivers", "warnings"):
        assert all(answer[part] == answers[0][part] for answer in answers)


# The five cases


@pytest.mark.parametrize("who, status", [
    ({}, "no_name"),
    ({"player_id": None, "player_name": None}, "no_name"),
    ({"player_name": ""}, "no_name"),
    ({"player_name": "  \t "}, "no_name"),
    ({"player_name": "Nobody Atall"}, "unknown_name"),
    ({"player_name": "Player 30"}, "unknown_name"),    # a real name, but not chosen from the list
    ({"player_id": 999_999}, "unknown_name"),
    ({"player_id": 0}, "unknown_name"),
    ({"player_id": -1, "player_name": ""}, "unknown_name"),
])
def test_without_a_known_player_there_is_only_a_status(files, possible_player, who, status):
    assert ask(files, possible_player["inputs"], **who)["comparison"] == {"status": status}


@pytest.mark.parametrize("share, label", [
    (0.1, "undervalued"), (1, "fairly_valued"), (2.345, "overvalued"), (10, "overvalued")])
def test_known_player_with_real_stats_gets_a_label(files, possible_player, share, label):
    inputs, number = possible_player["inputs"], possible_player["id"]
    predicted = ask(files, inputs)["predicted_value_eur"]
    recorded = round(predicted * share)
    set_recorded(files, number, {"eur": recorded, "date": SECRET_DATE})
    assert ask(files, inputs, player_id=number)["comparison"] == {
        "status": "labelled", "label": label, "recorded_value_eur": recorded, "recorded_date": SECRET_DATE,
        "gap_eur": recorded - predicted, "gap_percent": pytest.approx((share - 1) * 100, abs=0.05)}


def test_the_label_agrees_with_the_range_that_is_shown(files, possible_player):
    inputs, number = possible_player["inputs"], possible_player["id"]
    shown = ask(files, inputs)["fair_range_eur"]
    for recorded, label in [(shown["low"] - 2, "undervalued"), (shown["low"] + 2, "fairly_valued"),
                            (shown["high"] - 2, "fairly_valued"), (shown["high"] + 2, "overvalued")]:
        set_recorded(files, number, {"eur": recorded, "date": SECRET_DATE})
        assert ask(files, inputs, player_id=number)["comparison"]["label"] == label


def test_a_known_player_without_a_recorded_value(files, possible_player):
    set_recorded(files, possible_player["id"], None)
    answer = ask(files, possible_player["inputs"], player_id=possible_player["id"])
    assert answer["comparison"] == {"status": "no_recorded_value"}


def test_the_chosen_player_counts_and_not_the_name(files, possible_player):
    for name in ("", "Somebody Else", None):
        answer = ask(files, possible_player["inputs"], player_id=possible_player["id"], player_name=name)
        assert answer["comparison"]["status"] == "labelled"


@pytest.mark.parametrize("name", INPUTS)
def test_changing_any_input_removes_the_label_and_every_trace_of_the_value(files, possible_player, name):
    inputs, number = possible_player["inputs"], possible_player["id"]
    changed = {**inputs, name: another(name, inputs[name])}
    with TestClient(create_app(files)) as client:
        def send(values):
            return client.post("/api/predict", json={"player_id": number, "player_name": "x", "inputs": values})
        hypothetical = send(changed)
        assert hypothetical.json()["comparison"] == {"status": "hypothetical"}
        assert str(SECRET) not in hypothetical.text and SECRET_DATE not in hypothetical.text
        assert number not in [similar["id"] for similar in hypothetical.json()["similar_players"]]
        assert send(inputs).json()["comparison"]["status"] == "labelled"


def test_hypothetical_answers_use_the_changed_stats_and_nothing_about_the_real_player(files, possible_player):
    service, inputs, number = Service(files), possible_player["inputs"], possible_player["id"]
    for name in INPUTS:
        changed = {**inputs, name: another(name, inputs[name])}
        answers = []
        for recorded in ({"eur": 1, "date": "2026-05-01"}, {"eur": SECRET, "date": SECRET_DATE}, None):
            service.players[number]["recorded_value"] = recorded
            answers.append(service.predict(number, "x", changed))
        assert answers[0] == answers[1] == answers[2]
        anonymous = service.predict(None, None, changed)
        for part in ("predicted_value_eur", "fair_range_eur", "group", "drivers", "warnings"):
            assert answers[0][part] == anonymous[part]
        assert own_numbers(answers[0]) == own_numbers(anonymous)


def test_the_smallest_change_counts(files, possible_player):
    service, inputs = Service(files), possible_player["inputs"]
    for name, step in (("previous_value_eur", 1), ("mid_season_value_eur", -1), ("crosses_per_90", 0.01)):
        changed = {**inputs, name: round(inputs[name] + step, 2)}
        assert service.compare(possible_player["id"], None, changed, 5e6) == {"status": "hypothetical"}


def test_changed_stats_of_a_player_without_a_value_are_hypothetical_too(files, possible_player):
    set_recorded(files, possible_player["id"], None)
    changed = {**possible_player["inputs"], "age": another("age", possible_player["inputs"]["age"])}
    assert ask(files, changed, player_id=possible_player["id"])["comparison"] == {"status": "hypothetical"}


def test_stats_of_another_player_are_hypothetical(files, possible_player):
    other = next(player for player in read(files) if player["id"] != possible_player["id"])
    assert ask(files, other["inputs"], player_id=possible_player["id"])["comparison"] == {"status": "hypothetical"}


def test_the_name_is_never_sent_back(files, possible_player):
    with TestClient(create_app(files)) as client:
        for name in ("Zzyzx Qwerty", "\\ud800"):    # the second is half a character, which cannot be written back
            body = json.dumps({"inputs": possible_player["inputs"], "player_name": "NAME"}).replace("NAME", name)
            response = client.post("/api/predict", content=body, headers={"Content-Type": "application/json"})
            assert response.status_code == 200 and "Zzyzx" not in response.text
            assert response.json()["comparison"] == {"status": "unknown_name"}


def test_wrong_inputs_get_no_prediction(files, possible_player):
    with TestClient(create_app(files)) as client:
        response = client.post("/api/predict", json={"inputs": {**possible_player["inputs"], "age": 99}})
    assert response.status_code == 422
    assert response.json()["error"]["fields"] == {"age": "Age must be between 16 and 43."}


# Similar players


def make_pool(players):
    return pd.DataFrame([
        {"player_id": player["id"], "position": player["inputs"]["position"], "group": player["group"], **player["style"]}
        for player in players if player["recorded_value"]])


def test_similar_players_are_the_closest_ones_in_the_group(files):
    players = {player["id"]: player for player in read(files)}
    pool = make_pool(players.values())
    service = Service(files)
    lengths = set()
    for number, player in players.items():
        chosen = pd.Series({"position": player["inputs"]["position"], "group": player["group"], **player["style"]})
        expected = closest_players(chosen, pool, leave_out=number)
        similar = service.predict(number, None, player["inputs"])["similar_players"]
        assert [row["id"] for row in similar] == expected["player_id"].tolist()
        assert [row["distance"] for row in similar] == expected["distance"].round(2).tolist()
        for row in similar:
            real = players[row["id"]]
            assert row == {
                "id": real["id"], "name": real["name"], "clubs": real["clubs"], "age": real["inputs"]["age"],
                "league": real["inputs"]["league"], "distance": row["distance"],
                "recorded_value": real["recorded_value"], "stats": row["stats"]}
        lengths.add(len(similar))
    assert max(lengths) == 5


def test_a_player_without_a_recorded_value_is_never_recommended(files):
    players = read(files)
    twin, chosen = players[0], players[1]
    twin.update(inputs=chosen["inputs"], style=chosen["style"], group=chosen["group"], recorded_value=None)
    write(files, players)
    similar = Service(files).predict(chosen["id"], None, chosen["inputs"])["similar_players"]
    assert similar and twin["id"] not in [row["id"] for row in similar]


def test_group_is_described_from_the_saved_report(files):
    service = Service(files)
    report = read(files, "metadata.json")["groups"]
    for player in read(files):
        group = service.predict(None, None, player["inputs"])["group"]
        saved = report[player["inputs"]["position"]]["groups"][player["group"]]
        assert group == {
            "size": saved["size"], "description": saved["description"], "near_edge": player["near_edge"]}


# Chart numbers


def own_numbers(answer):
    """The style profile without the similar players, who differ when the chosen player is left out."""
    return [(stat["key"], stat["value"], stat["percentile"]) for stat in answer["style_profile"]["stats"]]


def test_both_charts_are_filled_in_every_case(files, possible_player):
    inputs, number = possible_player["inputs"], possible_player["id"]
    changed = {**inputs, "goals_per_90": 0.6}
    cases = {
        "no_name": ask(files, inputs), "unknown_name": ask(files, inputs, player_name="Nobody"),
        "labelled": ask(files, inputs, player_id=number), "hypothetical": ask(files, changed, player_id=number)}
    set_recorded(files, number, None)
    cases["no_recorded_value"] = ask(files, inputs, player_id=number)
    for status, answer in cases.items():
        assert answer["comparison"]["status"] == status
        sent = changed if status == "hypothetical" else inputs
        assert [(stat["key"], stat["value"]) for stat in answer["style_profile"]["stats"]] == [
            (name, sent[name]) for name in STATS]
        assert len(answer["drivers"]) == 7
        assert own_numbers(answer) == own_numbers(cases["no_name"]) or status == "hypothetical"


def test_style_profile_compares_with_the_known_players_of_the_position(files):
    service = Service(files)
    players = {player["id"]: player for player in read(files)}
    everyone = pd.DataFrame([player["inputs"] for player in players.values()])
    for number, player in list(players.items())[::7]:
        answer = service.predict(number, None, player["inputs"])
        similar = [rank_stats(players[row["id"]]["inputs"], everyone) for row in answer["similar_players"]]
        assert answer["style_profile"] == describe_style(player["inputs"], similar, everyone)
        assert answer["style_profile"]["pool_size"] == (everyone["position"] == player["inputs"]["position"]).sum()


def test_similar_players_have_the_same_ranks_as_when_they_are_chosen(files):
    service = Service(files)
    players = {player["id"]: player for player in read(files)}
    for number, player in list(players.items())[::7]:
        answer = service.predict(number, None, player["inputs"])
        for row in answer["similar_players"]:
            own = service.predict(row["id"], None, players[row["id"]]["inputs"])
            assert [(stat["key"], stat["value"], stat["percentile"]) for stat in row["stats"]] == own_numbers(own)
            assert all(set(stat) == {"key", "value", "percentile"} for stat in row["stats"])
        for place, stat in enumerate(answer["style_profile"]["stats"]):
            ranks = [row["stats"][place]["percentile"] for row in answer["similar_players"]]
            assert (stat["similar_low"], stat["similar_high"]) == (min(ranks, default=None), max(ranks, default=None))


def test_changed_stats_do_not_change_what_similar_players_show(files, possible_player):
    """Their numbers are their own: neither the visitor's stats nor the chosen player's real ones."""
    service, inputs, number = Service(files), possible_player["inputs"], possible_player["id"]
    for name in STATS:
        answer = service.predict(number, "x", {**inputs, name: another(name, inputs[name])})
        assert answer["comparison"] == {"status": "hypothetical"}
        assert number not in [row["id"] for row in answer["similar_players"]]
        for row in answer["similar_players"]:
            real = service.players[row["id"]]["inputs"]
            assert [(stat["key"], stat["value"]) for stat in row["stats"]] == [(key, real[key]) for key in STATS]


@pytest.mark.parametrize("position", POSITIONS)
def test_drivers_compare_with_the_saved_typical_player(files, position):
    """Worked out again here, one part at a time, with the saved model."""
    inputs = next(player["inputs"] for player in read(files) if player["inputs"]["position"] == position)
    model = joblib.load(files / "value_model.joblib")
    typical = read(files, "metadata.json")["typical"][position]
    answer = Service(files).predict(None, None, inputs)
    def value(**changes):
        return model.predict(pd.DataFrame([{**inputs, **changes, "year_ending": 2026}])).iloc[0]
    found = {driver["key"]: driver for driver in answer["drivers"]}
    for key, names in PARTS.items():
        expected = (sorted(value(league=league) for league in LEAGUES)[2] if key == "league"
                    else value(**{name: typical[name] for name in names}))
        assert found[key]["typical_prediction_eur"] == round(expected)
        assert found[key]["effect_eur"] == answer["predicted_value_eur"] - round(expected)


def test_hypothetical_style_profile_shows_nothing_of_the_real_stats(files, possible_player):
    service, inputs, number = Service(files), possible_player["inputs"], possible_player["id"]
    everyone = pd.DataFrame([player["inputs"] for player in read(files)])
    for name in STATS:
        changed = {**inputs, name: another(name, inputs[name])}
        answer = service.predict(number, "x", changed)
        similar = [rank_stats(service.players[row["id"]]["inputs"], everyone) for row in answer["similar_players"]]
        # The whole block, so an extra key or the real stats inside the similar range would show.
        assert answer["style_profile"] == describe_style(changed, similar, everyone)


# Warnings


def codes(answer):
    return [warning["code"] for warning in answer["warnings"]]


@pytest.fixture
def usual(files):
    """A service in which every input of one player lies inside what the model has seen."""
    metadata = read(files, "metadata.json")
    for ranges in metadata["seen"].values():
        ranges.update({name: {"low": low, "high": high} for name, (low, high) in LIMITS.items()})
        ranges["goals_per_90"] = {"low": 0, "high": 0.5}
        ranges["age"] = {"low": 20, "high": 30}
    metadata["seen"]["striker"]["goals_per_90"] = {"low": 0, "high": 1.5}
    write(files, metadata, "metadata.json")
    inputs = possible(read(files)[10]["inputs"])
    return Service(files), {**inputs, "position": "centre_back", "age": 25,
                            "previous_value_eur": 5_000_000, "mid_season_value_eur": 5_000_000}


def test_far_outside_the_seen_range(usual):
    service, inputs = usual
    def about(**changes):
        found = service.predict(None, None, {**inputs, **changes})["warnings"]
        return [warning for warning in found if warning["code"] == "outside_seen_range"]
    assert about() == [] and about(goals_per_90=0.55) == [] and about(age=31) == [] and about(age=19) == []
    assert about(goals_per_90=0.56) == [{
        "code": "outside_seen_range", "fields": ["goals_per_90"],
        "message": "The model has not learned from players in this position with such numbers, "
                   "so this prediction is less certain: Goals per 90."}]
    assert about(age=32)[0]["fields"] == ["age"] and about(age=18)[0]["fields"] == ["age"]
    assert about(goals_per_90=0.9, position="striker") == []
    both = about(goals_per_90=0.9, age=40)
    assert len(both) == 1 and both[0]["fields"] == ["age", "goals_per_90"]
    assert both[0]["message"].endswith(": Age, Goals per 90.")


@pytest.mark.parametrize("changes, fields", [
    ({}, None),
    ({"age": 20, "previous_value_eur": 975_000}, ["age", "previous_value_eur"]),
    ({"age": 20, "mid_season_value_eur": 975_000}, ["age", "mid_season_value_eur"]),
    ({"age": 20, "previous_value_eur": 1_000_000, "mid_season_value_eur": 1_000_000}, None),
    ({"age": 21, "previous_value_eur": 25_000, "mid_season_value_eur": 300_000}, None),
    ({"age": 21, "previous_value_eur": 25_000, "mid_season_value_eur": 275_000}, ["mid_season_value_eur"]),
    ({"age": 20, "mid_season_value_eur": 25_000}, ["age", "mid_season_value_eur"]),    # one warning is enough
    ({"previous_value_eur": 150_000_000, "mid_season_value_eur": 150_000_000}, None),
    ({"previous_value_eur": 150_025_000}, ["previous_value_eur"]),
    ({"previous_value_eur": 200_000_000, "mid_season_value_eur": 200_000_000},
     ["previous_value_eur", "mid_season_value_eur"]),
])
def test_few_examples(usual, changes, fields):
    service, inputs = usual
    found = [warning for warning in service.predict(None, None, {**inputs, **changes})["warnings"]
             if warning["code"] == "few_examples"]
    assert [warning["fields"] for warning in found] == ([fields] if fields else [])
    assert all("less certain" in warning["message"] for warning in found)


def test_nobody_similar(usual):
    service, inputs = usual
    extreme = service.predict(None, None, {**inputs, **{name: LIMITS[name][1] for name in STATS}})
    assert extreme["similar_players"][0]["distance"] > 4
    assert "nobody_similar" in codes(extreme) and extreme["group"]["near_edge"] is False
    for player in read_players(service):
        answer = service.predict(player["id"], None, player["inputs"])
        distances = [row["distance"] for row in answer["similar_players"]]
        far = not distances or distances[0] > 4    # some made-up groups have only one player
        assert ("nobody_similar" in codes(answer)) == far
        assert answer["group"]["near_edge"] == (player["near_edge"] and not far)


def read_players(service):
    return list(service.players.values())


# Starting up


@pytest.mark.parametrize("name", ["known_players.json", "metadata.json", "value_model.joblib", "clusters.joblib"])
def test_every_missing_file_is_named(files, name):
    (files / name).unlink()
    with pytest.raises(RuntimeError, match=f"{name} is missing.*python -m backend.train"):
        Service(files)


def test_models_from_another_version_are_refused(files):
    metadata = read(files, "metadata.json")
    metadata["versions"]["scikit-learn"] = "0.1"
    write(files, metadata, "metadata.json")
    with pytest.raises(RuntimeError, match="scikit-learn 0.1.*python -m backend.train"):
        Service(files)


# The real players


needs_real_files = pytest.mark.skipif(
    not (ARTIFACTS / "clusters.joblib").exists(), reason="run backend.train first")


@needs_real_files
def test_real_players_get_the_labels_of_the_final_test():
    """Every known player, compared without the slow parts, so this stays quick."""
    service = Service(ARTIFACTS)
    players = read_players(service)
    predicted = service.model.predict(pd.DataFrame([{**player["inputs"], "year_ending": 2026} for player in players]))
    found = [service.compare(player["id"], None, player["inputs"], value) for player, value in zip(players, predicted)]
    counts = pd.Series([answer.get("label", answer["status"]) for answer in found]).value_counts().to_dict()
    expected = service.metadata["test"]["labels"]["all"]
    assert counts == {**expected, "no_recorded_value": len(players) - sum(expected.values())}


@needs_real_files
def test_some_real_players_from_start_to_finish():
    with TestClient(create_app()) as client:
        for listed in client.get("/api/players").json()[::50]:
            loaded = client.get(f"/api/players/{listed['id']}").json()
            answer = client.post("/api/predict", json={"player_id": listed["id"], "inputs": loaded["inputs"]}).json()
            assert answer["comparison"]["status"] in ("labelled", "no_recorded_value")
            assert len(answer["similar_players"]) == 5
            assert "nobody_similar" not in codes(answer)
