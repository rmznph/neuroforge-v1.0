import uuid
from datetime import datetime
from typing import Annotated, Any, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

Status = Literal["processing", "ready", "failed"]
FillStrategy = Literal["drop_rows", "mean", "median", "most_frequent", "constant"]


class NumericFeature(BaseModel):
    kind: Literal["numeric"]
    name: str
    missing: FillStrategy = "median"
    fill_value: float | None = Field(default=None, allow_inf_nan=False)
    scaling: Literal["none", "minmax", "standard", "robust"] = "standard"


class CategoricalFeature(BaseModel):
    kind: Literal["categorical"]
    name: str
    missing: Literal["drop_rows", "most_frequent", "constant"] = "most_frequent"
    fill_value: str | None = Field(default=None, max_length=200, pattern=r"^[^\x00]*$")
    encoding: Literal["one_hot", "label"] = "one_hot"


Feature = Annotated[NumericFeature | CategoricalFeature, Field(discriminator="kind")]


class SplitConfig(BaseModel):
    """Shares in percent."""

    train: int = Field(default=70, ge=10, le=100)
    validation: int = Field(default=15, ge=0, le=90)
    test: int = Field(default=15, ge=0, le=90)
    seed: int = Field(default=42, ge=0, le=2**32 - 1)
    stratify: bool = True

    @model_validator(mode="after")
    def check_sum(self) -> Self:
        if self.train + self.validation + self.test != 100:
            raise ValueError("Shares must add up to 100")
        return self


class PreparationConfig(BaseModel):
    task: Literal["classification", "regression"]
    target: str
    features: list[Feature] = Field(max_length=1000)
    drop_duplicates: bool = False
    split: SplitConfig = SplitConfig()


class Issue(BaseModel):
    """An error blocks the preparation, a warning does not."""

    severity: Literal["error", "warning"]
    column: str | None = None
    message: str


class ValidationResponse(BaseModel):
    issues: list[Issue]


class PreparationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    status: Status
    error: str | None
    config: PreparationConfig
    report: dict[str, Any] | None
    created_at: datetime


class PreparedDataResponse(BaseModel):
    """Prepared data as a choice for a model."""

    id: uuid.UUID
    dataset_name: str
    target: str
    task: Literal["classification", "regression"]
    features: int
    classes: int | None
    created_at: datetime
