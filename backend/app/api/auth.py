from typing import Annotated

from fastapi import APIRouter, Cookie, HTTPException, Response, status

from app.api.deps import SessionDep
from app.core.config import API_PREFIX, get_settings
from app.schemas.user import LoginRequest, RegisterRequest, SessionResponse, UserResponse
from app.services import auth

router = APIRouter(prefix="/auth", tags=["auth"])

COOKIE_NAME = "refresh_token"
COOKIE_PATH = f"{API_PREFIX}/auth"
RefreshCookie = Annotated[str | None, Cookie(alias=COOKIE_NAME)]


def set_cookie(response: Response, result: auth.AuthSession) -> None:
    settings = get_settings()
    response.set_cookie(
        COOKIE_NAME,
        result.refresh_token,
        max_age=settings.refresh_token_days * 24 * 60 * 60,
        path=COOKIE_PATH,
        secure=settings.cookie_secure,
        httponly=True,
        samesite="strict",
    )


def _respond(response: Response, result: auth.AuthSession) -> SessionResponse:
    set_cookie(response, result)
    return SessionResponse(
        access_token=result.access_token,
        is_local=get_settings().data_dir is not None,
        user=UserResponse.model_validate(result.user),
    )


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(body: RegisterRequest, response: Response, session: SessionDep) -> SessionResponse:
    try:
        result = auth.register(session, body.email, body.name, body.password)
    except auth.EmailTakenError:
        raise HTTPException(status.HTTP_409_CONFLICT, "Email is already registered") from None
    return _respond(response, result)


@router.post("/login")
def login(body: LoginRequest, response: Response, session: SessionDep) -> SessionResponse:
    try:
        result = auth.login(session, body.email, body.password)
    except auth.InvalidCredentialsError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong email or password") from None
    return _respond(response, result)


@router.post("/refresh")
def refresh(
    response: Response, session: SessionDep, refresh_token: RefreshCookie = None
) -> SessionResponse:
    try:
        result = auth.refresh(session, refresh_token or "")
    except auth.InvalidCredentialsError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session has expired") from None
    return _respond(response, result)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(response: Response, session: SessionDep, refresh_token: RefreshCookie = None) -> None:
    if refresh_token:
        auth.logout(session, refresh_token)
    response.delete_cookie(COOKIE_NAME, path=COOKIE_PATH)
