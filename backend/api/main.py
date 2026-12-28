"""The website's backend.

Run from the project folder, after backend.train:  python -m uvicorn backend.api.main:app
"""

from contextlib import asynccontextmanager
from threading import Lock

import pandas as pd
from fastapi import APIRouter, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, RedirectResponse
from starlette.exceptions import HTTPException
from starlette.staticfiles import StaticFiles

from backend.api.schemas import CHOICES, INPUT_TEXT, STEPS, PredictRequest, explain_errors
from backend.api.service import Service
from backend.build_data import ARTIFACTS
from backend.data.build_table import LIMITS

PERIOD = "Year to June 2026"
LONGEST_REQUEST = 10_000  # bytes. The form sends less than 1,000

one_at_a_time = Lock()  # a small server stays quick enough to answer health checks

routes = APIRouter(prefix="/api")


def create_app(folder=ARTIFACTS, pages=None):
    """Return the backend. With "pages", the folder of the built website, it also serves the website itself."""
    if pages and not (pages / "index.html").exists():
        raise RuntimeError(f"{pages} has no pages. Run this first: npm.cmd --prefix frontend run build")

    @asynccontextmanager
    async def load_files(app):
        """Read the saved models and players once, when the server starts."""
        app.state.service = Service(folder)
        app.state.options = describe_inputs(app.state.service.players.values())
        yield

    app = FastAPI(title="Football market value", lifespan=load_files)
    app.add_middleware(RefuseLongRequests)
    app.include_router(routes)
    if pages:
        app.mount("/", StaticFiles(directory=pages, html=True))
    else:
        app.add_api_route("/", open_docs, include_in_schema=False)
    app.add_exception_handler(RequestValidationError, answer_wrong_input)
    app.add_exception_handler(HTTPException, answer_bad_request)
    app.add_exception_handler(Exception, answer_crash)
    return app


# Addresses. Only /predict may send the chosen player's recorded value, and only with a label.


def open_docs():
    """The server prints its bare address when it starts, so that address should lead somewhere."""
    return RedirectResponse("/docs")


@routes.get("/health")
async def health():
    return {"status": "ok"}


@routes.get("/options")
def options(request: Request):
    return request.app.state.options


@routes.get("/players")
def players(request: Request):
    return [
        {**{key: player[key] for key in ("id", "name", "search_name", "clubs", "birth_year")},
         "position": player["inputs"]["position"]}
        for player in request.app.state.service.players.values()
    ]


@routes.get("/players/{player_id}")
def one_player(player_id: int, request: Request):
    player = request.app.state.service.players.get(player_id)
    if player is None:
        return answer_error(404, "player_not_found", "This player is not in our list.")
    return {**{key: player[key] for key in ("id", "name", "clubs")}, "period": PERIOD, "inputs": player["inputs"]}


@routes.post("/predict")
def predict(asked: PredictRequest, request: Request):
    with one_at_a_time:
        return request.app.state.service.predict(asked.player_id, asked.player_name, asked.inputs.model_dump())


# Form description


def describe_inputs(players):
    """Return everything the form needs: labels, help, choices, limits and typical ranges."""
    table = pd.DataFrame([player["inputs"] for player in players])
    described = []
    for name, (label, section, text) in INPUT_TEXT.items():
        item = {"key": name, "label": label, "section": section, "help": text}
        if name in CHOICES:
            item["choices"] = [{"value": value, "label": shown} for value, shown in CHOICES[name].items()]
        else:
            low, high = LIMITS[name]
            item |= {"min": low, "max": high, "step": STEPS[name], "typical": typical_ranges(table, name)}
        described.append(item)
    return {"period": PERIOD, "inputs": described}


def typical_ranges(table, name):
    """Return the middle half of the known players: everyone, and each position."""
    groups = {"all": table[name], **dict(list(table.groupby("position")[name]))}
    step = STEPS[name]
    return {
        group: {end: round(round(values.quantile(share) / step) * step, 2)
                for end, share in (("low", 0.25), ("high", 0.75))}
        for group, values in groups.items()
    }


# Protection


class RefuseLongRequests:
    """Stop reading a request that is far too long, before it fills the memory."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        size = 0

        async def receive_and_count():
            nonlocal size
            message = await receive()
            size += len(message.get("body", b""))
            if size > LONGEST_REQUEST:
                raise HTTPException(413, "This request is too long")
            return message

        await self.app(scope, receive_and_count, send)


# Errors, always in the same shape


def answer_error(status, code, message, fields=None):
    return JSONResponse({"error": {"code": code, "message": message, "fields": fields or {}}}, status)


def answer_wrong_input(request, error):
    fields = explain_errors(error.errors())
    if not fields:
        return answer_unreadable()
    message = f"Please fix {len(fields)} input{'s' if len(fields) > 1 else ''}."
    return answer_error(422, "validation_error", message, fields)


def answer_unreadable():
    return answer_error(422, "validation_error", "The request could not be read.")


def answer_bad_request(request, error):
    """Answer a wrong address or method. FastAPI also reports some unreadable requests here, as 400."""
    if error.status_code == 400:
        return answer_unreadable()
    message = f"{error.detail}."
    if error.status_code == 404:
        message = "There is nothing at this address. Backend addresses start with /api, for example /api/players."
    return answer_error(error.status_code, "bad_request", message)


def answer_crash(request, error):
    return answer_error(500, "server_error", "Something went wrong on the server. Please try again.")


app = create_app()
