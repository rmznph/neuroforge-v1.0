from fastapi import APIRouter

from app.api.deps import CurrentUser, SessionDep
from app.models import User
from app.schemas.user import UserResponse, UserUpdate

router = APIRouter(prefix="/users", tags=["users"])


@router.get("/me", response_model=UserResponse)
def get_me(user: CurrentUser) -> User:
    return user


@router.patch("/me", response_model=UserResponse)
def update_me(body: UserUpdate, user: CurrentUser, session: SessionDep) -> User:
    user.name = body.name
    session.commit()
    return user
