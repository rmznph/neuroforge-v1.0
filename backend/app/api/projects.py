import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status

from app.api.deps import CurrentUser, SessionDep
from app.models import Project
from app.repositories import projects
from app.schemas.project import ProjectCreate, ProjectResponse, ProjectUpdate
from app.services.datasets import delete_files, project_prefix

router = APIRouter(prefix="/projects", tags=["projects"])


def get_project(project_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> Project:
    project = projects.get_for_user(session, user.id, project_id)
    if project is None:
        # Same answer for someone else's project, so its existence is not revealed.
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Project not found")
    return project


ProjectDep = Annotated[Project, Depends(get_project)]


@router.get("", response_model=list[ProjectResponse])
def list_projects(user: CurrentUser, session: SessionDep) -> list[Project]:
    return projects.list_for_user(session, user.id)


@router.post("", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
def create_project(body: ProjectCreate, user: CurrentUser, session: SessionDep) -> Project:
    project = projects.create_for_user(session, user.id, body.name, body.description)
    session.commit()
    return project


@router.get("/{project_id}", response_model=ProjectResponse)
def read_project(project: ProjectDep) -> Project:
    return project


@router.patch("/{project_id}", response_model=ProjectResponse)
def update_project(body: ProjectUpdate, project: ProjectDep, session: SessionDep) -> Project:
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(project, field, value)
    session.commit()
    return project


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(project: ProjectDep, session: SessionDep) -> None:
    session.delete(project)
    session.commit()
    delete_files(project_prefix(project.id))
