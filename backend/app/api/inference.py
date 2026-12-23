import pandas as pd
from fastapi import APIRouter, HTTPException, UploadFile, status

from app.api.registry import SavedModelDep
from app.schemas.registry import FilePredictionResponse, PredictionRequest, PredictionResponse
from app.services import inference as service
from app.services.data import DataError
from app.services.data.reading import read_table
from app.services.datasets import FileTooLargeError, check_upload

router = APIRouter(prefix="/inference", tags=["inference"])


@router.post("/{model_id}", response_model=PredictionResponse, response_model_exclude_none=True)
def predict_rows(body: PredictionRequest, saved: SavedModelDep) -> PredictionResponse:
    """Predict for rows with the original columns, from one to a thousand at a time."""
    # Columns that a row leaves out are missing values, the same as null.
    names = [feature["name"] for feature in saved.transform["features"]]
    frame = pd.DataFrame(
        [[row.get(name) for name in names] for row in body.rows], columns=names, dtype=object
    )
    frame = frame.where(frame.notna() & (frame != ""), None)
    try:
        result = service.predict(saved, frame, body.trace)
    except DataError as error:
        raise HTTPException(status.HTTP_409_CONFLICT, str(error)) from None
    return PredictionResponse(
        model_id=saved.id,
        predictions=service.to_predictions(saved, result, len(frame)),
        warnings=result.warnings,
        inference_time_ms=result.milliseconds,
        network=result.snapshot,
    )


@router.post("/{model_id}/file")
def predict_file(file: UploadFile, saved: SavedModelDep) -> FilePredictionResponse:
    """Predict for every row of a table. If it has the true answers, the quality is measured."""
    try:
        _, file_format, _ = check_upload(file.filename or "", file.file, service.MAX_FILE_MB)
        table = read_table(file.file.read(), file_format)
        return FilePredictionResponse(model_id=saved.id, **service.predict_table(saved, table))
    except FileTooLargeError:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, "File is too large") from None
    except DataError as error:
        raise HTTPException(status.HTTP_409_CONFLICT, str(error)) from None
