from fastapi import FastAPI

from app.api import auth, datasets, health, models, preparations, projects, training, users
from app.core.config import API_PREFIX


def create_app() -> FastAPI:
    app = FastAPI(title="NEUROFORGE", version="0.1.0")
    for module in (health, auth, users, projects, datasets, preparations, models, training):
        app.include_router(module.router, prefix=API_PREFIX)
    return app


app = create_app()
