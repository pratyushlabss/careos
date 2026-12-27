"""MyCareOS API."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from . import auth
from .config import get_settings
from .db import init_db
from .routes import care, insights, mlapi, move, plan, profiles, reports, sharing, track

log = logging.getLogger("mycareos")


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(title="MyCareOS API", version="3.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=get_settings().cors_list, allow_credentials=False,
                   allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
                   allow_headers=["Authorization", "Content-Type"],
                   max_age=7200)  # browsers ask permission before each address; let them remember for two hours


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Cache-Control"] = "no-store"
    return response


GENERIC = {400: "The request was not valid. Check what you entered and try again.",
           404: "We could not find that page. Check the address and try again.",
           405: "That action is not allowed here.",
           401: auth.NOT_SIGNED_IN}


@app.exception_handler(StarletteHTTPException)
async def http_error(request: Request, exc: StarletteHTTPException):
    detail = exc.detail if isinstance(exc.detail, str) and exc.detail and exc.detail[0].isupper() and \
        exc.detail.endswith((".", "?")) else GENERIC.get(exc.status_code, str(exc.detail))
    return JSONResponse({"detail": detail}, status_code=exc.status_code, headers=getattr(exc, "headers", None))


FIELD_NAMES = {"file": "file", "question": "question", "days": "number of days", "taken_on": "test date",
               "due_on": "due date", "on": "date", "birth_year": "birth year", "waist_cm": "waist size"}


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError):
    errs = exc.errors()
    first = errs[0] if errs else {}
    loc = [str(x) for x in first.get("loc", []) if x not in ("body", "query", "path")]
    field = FIELD_NAMES.get(loc[-1], loc[-1].replace("_", " ")) if loc else "request"
    if not loc and first.get("type") in ("json_invalid", "model_attributes_type", "missing"):
        msg = "The request was not valid. Check what you entered and try again."
    elif first.get("type") == "missing":
        msg = f"The {field} is missing. Fill it in and try again."
    elif first.get("type") == "string_too_long" and loc and loc[-1] == "question":
        msg = "Your question is too long. Keep it under 500 characters."
    else:
        msg = f"Check the {field}: {first.get('msg', 'it is not valid').rstrip('.').lower()}."
    return JSONResponse({"detail": msg}, status_code=422)


@app.exception_handler(Exception)
async def unexpected(request: Request, exc: Exception):
    log.exception("unhandled error")
    return JSONResponse({"detail": "Something went wrong on our side. Try again in a minute."}, status_code=500,
                        headers={"X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
                                 "Cache-Control": "no-store"})


@app.get("/health", tags=["health"])
def health() -> dict:
    return {"status": "ok"}


app.include_router(auth.router)
for r in (profiles, reports, care, insights, sharing, mlapi, track, move, plan):
    app.include_router(r.router)
