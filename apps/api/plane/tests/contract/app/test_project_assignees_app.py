# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""
Projects carry a priority, a status (in progress / on hold / completed) and a list of
assignees (staff in charge). Assignees are separate from members (access), but
assigning someone also gives them access to the project.
"""

import pytest
from rest_framework import status

from plane.db.models import Department, DepartmentMember, Project, ProjectMember, User, WorkspaceMember

ADMIN, MEMBER, GUEST = 20, 15, 5


def _make_user(email: str) -> User:
    local_part = email.split("@")[0]
    return User.objects.create(email=email, username=local_part, first_name=local_part)


def _workspace_user(workspace, email, role=MEMBER) -> User:
    user = _make_user(email)
    WorkspaceMember.objects.create(workspace=workspace, member=user, role=role, is_active=True)
    return user


def _projects_url(workspace) -> str:
    return f"/api/workspaces/{workspace.slug}/projects/"


def _membership(project, user):
    return ProjectMember.objects.filter(project=project, member=user).first()


@pytest.fixture
def staff(db, workspace):
    return _workspace_user(workspace, "staff@vegecoop.co.jp")


@pytest.fixture
def other_staff(db, workspace):
    return _workspace_user(workspace, "other@vegecoop.co.jp")


@pytest.mark.contract
class TestCreateWithAssignees:
    @pytest.mark.django_db
    def test_assignees_priority_and_status_are_saved(self, session_client, workspace, staff, other_staff):
        response = session_client.post(
            _projects_url(workspace),
            {
                "name": "スタッフDB",
                "identifier": "STAFF",
                "priority": "urgent",
                "status": "on_hold",
                "assignee_ids": [str(staff.id), str(other_staff.id)],
            },
            format="json",
        )

        assert response.status_code == status.HTTP_201_CREATED
        assert response.data["priority"] == "urgent"
        assert response.data["status"] == "on_hold"
        assert {str(user_id) for user_id in response.data["assignee_ids"]} == {str(staff.id), str(other_staff.id)}

    @pytest.mark.django_db
    def test_assignees_become_project_members(self, session_client, workspace, staff):
        response = session_client.post(
            _projects_url(workspace),
            {"name": "スタッフDB", "identifier": "STAFF", "assignee_ids": [str(staff.id)]},
            format="json",
        )

        project = Project.objects.get(pk=response.data["id"])
        membership = _membership(project, staff)
        assert membership.is_active is True
        assert membership.role == MEMBER

    @pytest.mark.django_db
    def test_guest_assignee_stays_guest(self, session_client, workspace):
        guest = _workspace_user(workspace, "guest@vegecoop.co.jp", role=GUEST)

        response = session_client.post(
            _projects_url(workspace),
            {"name": "スタッフDB", "identifier": "STAFF", "assignee_ids": [str(guest.id)]},
            format="json",
        )

        assert _membership(Project.objects.get(pk=response.data["id"]), guest).role == GUEST

    @pytest.mark.django_db
    def test_defaults_without_assignees(self, session_client, workspace):
        response = session_client.post(
            _projects_url(workspace), {"name": "スタッフDB", "identifier": "STAFF"}, format="json"
        )

        assert response.status_code == status.HTTP_201_CREATED
        assert response.data["priority"] == "none"
        assert response.data["status"] == "in_progress"
        assert response.data["assignee_ids"] == []

    @pytest.mark.django_db
    def test_rejects_non_workspace_assignee(self, session_client, workspace):
        outsider = _make_user("outsider@vegecoop.co.jp")

        response = session_client.post(
            _projects_url(workspace),
            {"name": "スタッフDB", "identifier": "STAFF", "assignee_ids": [str(outsider.id)]},
            format="json",
        )

        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert not Project.objects.filter(identifier="STAFF").exists()

    @pytest.mark.django_db
    def test_rejects_unknown_priority_and_status(self, session_client, workspace):
        for field, value in (("priority", "critical"), ("status", "cancelled")):
            response = session_client.post(
                _projects_url(workspace),
                {"name": f"P {field}", "identifier": field[:5].upper(), field: value},
                format="json",
            )
            assert response.status_code == status.HTTP_400_BAD_REQUEST


@pytest.mark.contract
class TestUpdateAssignees:
    @pytest.fixture
    def project(self, session_client, workspace):
        response = session_client.post(
            _projects_url(workspace), {"name": "スタッフDB", "identifier": "STAFF"}, format="json"
        )
        return Project.objects.get(pk=response.data["id"])

    def _patch(self, session_client, workspace, project, data):
        return session_client.patch(f"{_projects_url(workspace)}{project.id}/", data, format="json")

    @pytest.mark.django_db
    def test_replaces_assignees_and_updates_status(self, session_client, workspace, project, staff, other_staff):
        self._patch(session_client, workspace, project, {"assignee_ids": [str(staff.id)]})
        response = self._patch(
            session_client,
            workspace,
            project,
            {"assignee_ids": [str(other_staff.id)], "status": "completed", "priority": "low"},
        )

        assert response.status_code == status.HTTP_200_OK
        project.refresh_from_db()
        assert list(project.assignees.all()) == [other_staff]
        assert project.status == "completed"
        assert project.priority == "low"
        # Removing someone from the assignees keeps their access
        assert _membership(project, staff).is_active is True

    @pytest.mark.django_db
    def test_patch_without_assignees_keeps_them(self, session_client, workspace, project, staff):
        self._patch(session_client, workspace, project, {"assignee_ids": [str(staff.id)]})
        self._patch(session_client, workspace, project, {"priority": "high"})

        assert list(project.assignees.all()) == [staff]

    @pytest.mark.django_db
    def test_department_member_assignee_keeps_access_after_leaving_department(
        self, session_client, workspace, project, staff
    ):
        department = Department.objects.create(workspace=workspace, name="Sales", prefix="SLS")
        project.department = department
        project.save(update_fields=["department"])
        DepartmentMember.objects.create(
            workspace=workspace, department=department, member=staff, role=MEMBER, full_access=True
        )
        ProjectMember.objects.create(
            project=project, workspace=workspace, member=staff, role=MEMBER, source_department=department
        )

        self._patch(session_client, workspace, project, {"assignee_ids": [str(staff.id)]})

        assert _membership(project, staff).source_department_id is None

    @pytest.mark.django_db
    def test_list_includes_assignees_priority_and_status(self, session_client, workspace, project, staff):
        self._patch(
            session_client,
            workspace,
            project,
            {"assignee_ids": [str(staff.id)], "priority": "high", "status": "on_hold"},
        )

        response = session_client.get(_projects_url(workspace))

        item = next(item for item in response.data if str(item["id"]) == str(project.id))
        assert [str(user_id) for user_id in item["assignee_ids"]] == [str(staff.id)]
        assert item["priority"] == "high"
        assert item["status"] == "on_hold"

    @pytest.mark.django_db
    def test_list_has_empty_assignees(self, session_client, workspace, project):
        response = session_client.get(_projects_url(workspace))

        item = next(item for item in response.data if str(item["id"]) == str(project.id))
        assert item["assignee_ids"] == []
