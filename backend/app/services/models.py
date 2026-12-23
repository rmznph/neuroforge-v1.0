"""Creating models and saving versions of their architecture."""

import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Model, ModelVersion, PreprocessingConfig, Project
from app.repositories import datasets
from app.schemas.model import ModelData
from app.schemas.preparation import PreparedDataResponse
from app.services.datasets import project_prefix
from neural_spec import Architecture, DataShape, Task

BLOCK_DISTANCE = 120


class PreparationNotFoundError(Exception):
    pass


def model_prefix(model: Model) -> str:
    return f"{project_prefix(model.project_id)}models/{model.id}/"


def list_prepared_data(
    session: Session, user_id: uuid.UUID, project_id: uuid.UUID
) -> list[PreparedDataResponse]:
    result = []
    for preparation, dataset_name in datasets.list_ready_preparations(session, user_id, project_id):
        shape = data_shape(preparation)
        result.append(
            PreparedDataResponse(
                id=preparation.id,
                dataset_name=dataset_name,
                target=preparation.config["target"],
                task=preparation.config["task"],
                features=shape.features,
                classes=shape.classes,
                created_at=preparation.created_at,
            )
        )
    return result


def data_shape(preparation: PreprocessingConfig) -> DataShape:
    report = preparation.report or {}
    classes = report["classes"]
    return DataShape(
        features=report["output_features"], classes=None if classes is None else len(classes)
    )


def model_data_shape(session: Session, model: Model) -> DataShape | None:
    if model.preparation_id is None:
        return None
    return data_shape(session.get_one(PreprocessingConfig, model.preparation_id))


def set_data(session: Session, user_id: uuid.UUID, model: Model, data: ModelData) -> None:
    if data.preparation_id is None:
        assert data.task is not None
        model.preparation_id, model.task = None, data.task
        return
    for item in list_prepared_data(session, user_id, model.project_id):
        if item.id == data.preparation_id:
            model.preparation_id, model.task = item.id, item.task
            return
    raise PreparationNotFoundError


def starter_architecture(task: Task, data: DataShape | None) -> Architecture:
    """A small network that already works, so that nobody begins with an empty canvas."""
    features = data.features if data else 10
    outputs = 1 if task == "regression" else (data and data.classes) or 2
    blocks: list[dict] = [
        {"type": "input", "features": features},
        {"type": "dense", "units": 64},
        {"type": "relu"},
        {"type": "dense", "units": 32},
        {"type": "relu"},
        {"type": "output", "units": outputs},
    ]
    nodes = [
        {"id": f"node-{i}", "position": {"x": 0, "y": i * BLOCK_DISTANCE}, **block}
        for i, block in enumerate(blocks, start=1)
    ]
    edges = [
        {"source": first["id"], "target": second["id"]}
        for first, second in zip(nodes, nodes[1:], strict=False)
    ]
    return Architecture.model_validate({"nodes": nodes, "edges": edges})


def create(
    session: Session, user_id: uuid.UUID, project: Project, name: str, data: ModelData
) -> Model:
    model = Model(project_id=project.id, name=name)
    set_data(session, user_id, model, data)
    session.add(model)
    session.flush()
    architecture = starter_architecture(model.task, model_data_shape(session, model))
    session.add(
        ModelVersion(model_id=model.id, number=1, architecture=architecture.model_dump(mode="json"))
    )
    session.commit()
    return model


def save_version(session: Session, model: Model, architecture: Architecture) -> ModelVersion:
    # Locking the model gives parallel saves different numbers.
    session.refresh(model, with_for_update=True)
    last = session.scalar(
        select(func.max(ModelVersion.number)).where(ModelVersion.model_id == model.id)
    )
    version = ModelVersion(
        model_id=model.id,
        number=(last or 0) + 1,
        architecture=architecture.model_dump(mode="json"),
    )
    session.add(version)
    model.updated_at = func.now()
    session.commit()
    return version
