# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""
Projects carry a requester (free text, may be someone outside the workspace) and a
hand-set priority rank (1 first). A project that reaches 100% progress is marked
completed automatically.
"""

import pytest
from rest_framework import status

from plane.db.models import Project


def _projects_url(workspace) -> str:
    return f"/api/workspaces/{workspace.slug}/projects/"


def _project_url(workspace, project) -> str:
    return f"/api/workspaces/{workspace.slug}/projects/{project.id}/"


def _create(session_client, workspace, **extra):
    return session_client.post(
        _projects_url(workspace), {"name": "スタッフDB", "identifier": "STAFF", **extra}, format="json"
    )


@pytest.mark.contract
class TestRequesterAndRank:
    @pytest.mark.django_db
    def test_saved_on_create(self, session_client, workspace):
        response = _create(session_client, workspace, requester="  営業部 田中さん ", priority_order=2)

        assert response.status_code == status.HTTP_201_CREATED
        assert response.data["requester"] == "営業部 田中さん"
        assert response.data["priority_order"] == 2

    @pytest.mark.django_db
    def test_defaults(self, session_client, workspace):
        response = _create(session_client, workspace)

        assert response.data["requester"] == ""
        assert response.data["priority_order"] is None

    @pytest.mark.django_db
    def test_rank_must_be_positive(self, session_client, workspace):
        response = _create(session_client, workspace, priority_order=0)

        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert not Project.objects.filter(identifier="STAFF").exists()

    @pytest.mark.django_db
    def test_updated_and_cleared(self, session_client, workspace):
        project = Project.objects.get(pk=_create(session_client, workspace).data["id"])

        response = session_client.patch(
            _project_url(workspace, project), {"requester": "取引先A社", "priority_order": 1}, format="json"
        )
        assert response.status_code == status.HTTP_200_OK
        project.refresh_from_db()
        assert (project.requester, project.priority_order) == ("取引先A社", 1)

        session_client.patch(_project_url(workspace, project), {"requester": "", "priority_order": None}, format="json")
        project.refresh_from_db()
        assert (project.requester, project.priority_order) == ("", None)

    @pytest.mark.django_db
    def test_listed(self, session_client, workspace):
        _create(session_client, workspace, requester="営業部", priority_order=3)

        response = session_client.get(_projects_url(workspace))

        row = next(row for row in response.data if row["identifier"] == "STAFF")
        assert (row["requester"], row["priority_order"]) == ("営業部", 3)


@pytest.mark.contract
class TestCompletedAtFullProgress:
    @pytest.mark.django_db
    def test_reaching_100_marks_completed(self, session_client, workspace):
        project = Project.objects.get(pk=_create(session_client, workspace).data["id"])

        response = session_client.patch(_project_url(workspace, project), {"progress": 100}, format="json")

        assert response.status_code == status.HTTP_200_OK
        assert response.data["status"] == "completed"
        project.refresh_from_db()
        assert project.status == "completed"

    @pytest.mark.django_db
    def test_below_100_keeps_status(self, session_client, workspace):
        project = Project.objects.get(pk=_create(session_client, workspace, status="on_hold").data["id"])

        session_client.patch(_project_url(workspace, project), {"progress": 99}, format="json")

        project.refresh_from_db()
        assert project.status == "on_hold"

    @pytest.mark.django_db
    def test_save_with_update_fields_writes_status(self, session_client, workspace):
        project = Project.objects.get(pk=_create(session_client, workspace).data["id"])

        project.progress = 100
        project.save(update_fields=["progress"])

        project.refresh_from_db()
        assert project.status == "completed"
