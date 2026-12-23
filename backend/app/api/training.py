import asyncio
import uuid
from typing import Annotated

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    Response,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from fastapi.concurrency import run_in_threadpool
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.api.deps import CurrentUser, SessionDep
from app.api.models import get_model
from app.core import storage
from app.core.security import InvalidTokenError, decode_token
from app.db.session import get_engine
from app.models import TrainingRun
from app.repositories import models
from app.repositories import training as repository
from app.schemas.training import (
    ComparedRun,
    Frame,
    TrainingRunCreate,
    TrainingRunResponse,
    TrainingRunUpdate,
    TrainingSubscription,
    TrainingUpdate,
)
from app.services import training as service
from app.services.datasets import delete_files
from app.workers.training import start
from neural_spec import EpochResult

router = APIRouter(tags=["training"])

EPOCHS_PER_MESSAGE = 1000
HISTORY_POINTS = 500
UPDATE_SECONDS = 0.5
# Codes from 4000 on are free for applications. They repeat the HTTP ones.
WS_UNAUTHORIZED = 4401
WS_NOT_FOUND = 4404


def get_run(run_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> TrainingRun:
    run = repository.get_for_user(session, user.id, run_id)
    if run is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Training run not found")
    service.fail_if_lost(session, run)
    return run


RunDep = Annotated[TrainingRun, Depends(get_run)]


def _refused(error: service.TrainingRefusedError) -> HTTPException:
    return HTTPException(status.HTTP_409_CONFLICT, str(error))


@router.get("/training-runs", response_model=list[TrainingRunResponse])
def list_runs(
    user: CurrentUser,
    session: SessionDep,
    model_id: uuid.UUID | None = None,
    project_id: uuid.UUID | None = None,
) -> list[TrainingRun]:
    """Runs of a model or of a whole project, the latest first."""
    if model_id:
        runs = repository.list_for_model(session, user.id, model_id)
    elif project_id:
        runs = repository.list_for_project(session, user.id, project_id)
    else:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "Either model_id or project_id is required"
        )
    for run in runs:
        service.fail_if_lost(session, run)
    return runs


@router.post(
    "/training-runs", response_model=TrainingRunResponse, status_code=status.HTTP_201_CREATED
)
def create_run(body: TrainingRunCreate, user: CurrentUser, session: SessionDep) -> TrainingRun:
    """Start training a saved version of a model on the data the model is linked to."""
    model = get_model(body.model_id, user, session)
    version = models.get_version(session, model.id, body.version_number)
    if version is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Version not found")
    try:
        run = service.create(session, model, version, body)
    except service.TrainingRefusedError as error:
        raise _refused(error) from None
    start(run, session)
    return run


@router.get("/training-runs/{run_id}", response_model=TrainingRunResponse)
def read_run(run: RunDep) -> TrainingRun:
    return run


@router.patch("/training-runs/{run_id}", response_model=TrainingRunResponse)
def update_run(body: TrainingRunUpdate, run: RunDep, session: SessionDep) -> TrainingRun:
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(run, field, value)
    session.commit()
    return run


@router.get("/training-runs/{run_id}/report")
def read_report(run: RunDep) -> Response:
    """Curves, error tables and samples behind the metrics, one part per split."""
    if run.metrics is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "The run is not evaluated")
    return Response(storage.load(service.report_key(run)), media_type="application/json")


@router.get("/training-runs/{run_id}/metrics", response_model=list[EpochResult])
def read_metrics(
    run: RunDep,
    session: SessionDep,
    after: int = 0,
    limit: Annotated[int, Query(ge=1, le=10_000)] = 10_000,
) -> list[dict]:
    return repository.list_epochs(session, run.id, after, limit)


@router.get("/training-runs/{run_id}/frames", response_model=list[Frame])
def read_frames(run: RunDep) -> list[dict]:
    """Pictures of the network in some epochs. Runs of older versions have none."""
    return run.frames or []


@router.post("/training-runs/{run_id}/pause", response_model=TrainingRunResponse)
def pause_run(run: RunDep, session: SessionDep) -> TrainingRun:
    try:
        service.ask(session, run, "pause")
    except service.TrainingRefusedError as error:
        raise _refused(error) from None
    return run


@router.post("/training-runs/{run_id}/stop", response_model=TrainingRunResponse)
def stop_run(run: RunDep, session: SessionDep) -> TrainingRun:
    try:
        service.ask(session, run, "stop")
    except service.TrainingRefusedError as error:
        raise _refused(error) from None
    return run


@router.post("/training-runs/{run_id}/resume", response_model=TrainingRunResponse)
def resume_run(run: RunDep, session: SessionDep) -> TrainingRun:
    """Continue a paused run, or a failed one from its last checkpoint."""
    try:
        service.prepare_resume(session, run)
    except service.TrainingRefusedError as error:
        raise _refused(error) from None
    start(run, session)
    return run


@router.post(
    "/training-runs/{run_id}/restart",
    response_model=TrainingRunResponse,
    status_code=status.HTTP_201_CREATED,
)
def restart_run(run: RunDep, session: SessionDep) -> TrainingRun:
    """Create a new run with the same network, data and settings."""
    try:
        repeated = service.repeat(session, run)
    except service.TrainingRefusedError as error:
        raise _refused(error) from None
    start(repeated, session)
    return repeated


@router.get("/experiments/compare", response_model=list[ComparedRun])
def compare_runs(
    run_id: Annotated[list[uuid.UUID], Query(min_length=2, max_length=4)],
    user: CurrentUser,
    session: SessionDep,
) -> list[ComparedRun]:
    runs = [get_run(item, user, session) for item in dict.fromkeys(run_id)]
    if len({run.task for run in runs}) > 1:
        raise HTTPException(status.HTTP_409_CONFLICT, "Классификацию и регрессию сравнить нельзя.")
    return [
        ComparedRun(
            run=TrainingRunResponse.model_validate(run),
            architecture=run.version.architecture,
            history=repository.list_history(session, run, HISTORY_POINTS),
        )
        for run in runs
    ]


@router.delete("/training-runs/{run_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_run(run: RunDep, session: SessionDep) -> None:
    """A worker notices the deletion at the end of the epoch and stops."""
    prefix = service.run_prefix(run.model, run.id)
    session.delete(run)
    session.commit()
    delete_files(prefix)


def _load_update(user_id: uuid.UUID, run_id: uuid.UUID, after: int) -> TrainingUpdate | None:
    with Session(get_engine(), expire_on_commit=False) as session:
        run = repository.get_for_user(session, user_id, run_id)
        if run is None:
            return None
        service.fail_if_lost(session, run)
        # A resumed run may have gone back to an earlier epoch.
        after = min(after, run.epochs_done)
        epochs = repository.list_epochs(session, run.id, after, EPOCHS_PER_MESSAGE)
        return TrainingUpdate(
            run=TrainingRunResponse.model_validate(run),
            epochs=epochs,
            network=service.network_picture(session, run),
        )


async def _authenticate(websocket: WebSocket) -> tuple[uuid.UUID, int] | None:
    try:
        text = await asyncio.wait_for(websocket.receive_text(), timeout=10)
        message = TrainingSubscription.model_validate_json(text)
        user_id, _ = decode_token(message.token, "access")
    except (TimeoutError, ValidationError, InvalidTokenError):
        return None
    return user_id, message.after


@router.websocket("/ws/training/{run_id}")
async def watch_run(websocket: WebSocket, run_id: uuid.UUID) -> None:
    """Send the state of a run and its new epochs until it ends."""
    await websocket.accept()
    try:
        subscription = await _authenticate(websocket)
        if subscription is None:
            await websocket.close(WS_UNAUTHORIZED)
            return
        user_id, after = subscription
        # Completes when the client leaves. Nothing else is expected from it.
        departure = asyncio.create_task(websocket.receive())
        try:
            await _send_updates(websocket, departure, user_id, run_id, after)
        finally:
            departure.cancel()
    except WebSocketDisconnect:
        pass


async def _send_updates(
    websocket: WebSocket, departure: asyncio.Task, user_id: uuid.UUID, run_id: uuid.UUID, after: int
) -> None:
    previous = None
    while not departure.done():
        update = await run_in_threadpool(_load_update, user_id, run_id, after)
        if update is None:
            await websocket.close(WS_NOT_FOUND)
            return
        if update.epochs or update.run != previous:
            await websocket.send_text(update.model_dump_json())
        previous = update.run
        after = update.epochs[-1].epoch if update.epochs else min(after, update.run.epochs_done)
        if len(update.epochs) == EPOCHS_PER_MESSAGE:
            continue
        if update.run.status in {"completed", "stopped", "failed"}:
            await websocket.close()
            return
        await asyncio.wait({departure}, timeout=UPDATE_SECONDS)
