from fastapi import FastAPI

from app.api import (
    auth,
    dashboard,
    datasets,
    health,
    inference,
    models,
    preparations,
    projects,
    registry,
    training,
    users,
)
from app.core.config import API_PREFIX


def create_app() -> FastAPI:
    app = FastAPI(title="NEUROFORGE", version="0.1.0")
    for module in (
        health,
        auth,
        users,
        dashboard,
        projects,
        datasets,
        preparations,
        models,
        training,
        registry,
        inference,
    ):
        app.include_router(module.router, prefix=API_PREFIX)
    return app


app = create_app()
