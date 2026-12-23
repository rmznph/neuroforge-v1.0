import uuid
from datetime import datetime
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, EmailStr, Field, StringConstraints

Email = Annotated[EmailStr, AfterValidator(str.lower)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class RegisterRequest(BaseModel):
    email: Email
    name: Name
    password: str = Field(min_length=8, max_length=128)


class LoginRequest(BaseModel):
    email: Email
    password: str = Field(max_length=128)


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    name: str
    created_at: datetime


class UserUpdate(BaseModel):
    name: Name


class SessionResponse(BaseModel):
    """The refresh token is not here: it is set as an HttpOnly cookie."""

    access_token: str
    token_type: str = "bearer"
    # The desktop application: one user, who is signed in without a password.
    is_local: bool = False
    user: UserResponse
