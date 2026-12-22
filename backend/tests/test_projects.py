import pytest

PROJECTS = "/api/v1/projects"


def test_project_lifecycle(client, register):
    headers = register()
    created = client.post(PROJECTS, headers=headers, json={"name": "Iris", "description": "Demo"})
    assert created.status_code == 201
    url = f"{PROJECTS}/{created.json()['id']}"

    updated = client.patch(url, headers=headers, json={"name": "Iris 2"})
    assert updated.status_code == 200
    assert (updated.json()["name"], updated.json()["description"]) == ("Iris 2", "Demo")
    assert client.get(url, headers=headers).json() == updated.json()

    assert client.delete(url, headers=headers).status_code == 204
    assert client.get(url, headers=headers).status_code == 404
    assert client.get(PROJECTS, headers=headers).json() == []


def test_recently_changed_projects_come_first(client, register):
    headers = register()
    first, _ = (
        client.post(PROJECTS, headers=headers, json={"name": name}).json() for name in ("A", "B")
    )
    client.patch(f"{PROJECTS}/{first['id']}", headers=headers, json={"description": "new"})
    names = [project["name"] for project in client.get(PROJECTS, headers=headers).json()]
    assert names == ["A", "B"]


@pytest.mark.parametrize("name", ["", "   ", None, "x" * 101])
def test_invalid_name_is_rejected(client, register, name):
    headers = register()
    assert client.post(PROJECTS, headers=headers, json={"name": name}).status_code == 422
    project = client.post(PROJECTS, headers=headers, json={"name": "Valid"}).json()
    url = f"{PROJECTS}/{project['id']}"
    assert client.patch(url, headers=headers, json={"name": name}).status_code == 422


def test_users_cannot_reach_each_others_projects(client, register):
    owner = register("owner@example.com")
    stranger = register("stranger@example.com")
    url = (
        f"{PROJECTS}/" + client.post(PROJECTS, headers=owner, json={"name": "Secret"}).json()["id"]
    )

    assert client.get(PROJECTS, headers=stranger).json() == []
    assert client.get(url, headers=stranger).status_code == 404
    assert client.patch(url, headers=stranger, json={"name": "Mine"}).status_code == 404
    assert client.delete(url, headers=stranger).status_code == 404
    assert client.get(url, headers=owner).json()["name"] == "Secret"


def test_authentication_is_required(client):
    assert client.get(PROJECTS).status_code == 401
    assert client.post(PROJECTS, json={"name": "X"}).status_code == 401
