# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""
Projects created in a department with a prefix get the identifier ``<PREFIX><NN>``.

The number is one more than the highest already used with that prefix in the
workspace (deleted projects included), so identifiers never repeat.
"""

import pytest
from django.utils import timezone
from rest_framework import status

from plane.db.models import Department, Project, Workspace
from plane.utils.project_identifier import next_department_identifier, resolve_department_identifier


def _projects_url(workspace) -> str:
    return f"/api/workspaces/{workspace.slug}/projects/"


def _next_identifier_url(workspace, department) -> str:
    return f"/api/workspaces/{workspace.slug}/departments/{department.id}/next-identifier/"


def _project(workspace, identifier, department=None, deleted=False) -> Project:
    project = Project.objects.create(
        name=f"Project {identifier}", identifier=identifier, workspace=workspace, department=department
    )
    if deleted:
        project.deleted_at = timezone.now()
        project.save(update_fields=["deleted_at"])
    return project


@pytest.fixture
def department(db, workspace):
    return Department.objects.create(workspace=workspace, name="GS原宿", prefix="GSH")


@pytest.mark.contract
class TestNextDepartmentIdentifier:
    @pytest.mark.django_db
    def test_first_project_starts_at_01(self, workspace):
        assert next_department_identifier(workspace.id, "GSH") == "GSH01"

    @pytest.mark.django_db
    def test_uses_highest_number_not_count(self, workspace, department):
        _project(workspace, "GSH01", department)
        _project(workspace, "GSH07", department)
        assert next_department_identifier(workspace.id, "GSH") == "GSH08"

    @pytest.mark.django_db
    def test_deleted_project_numbers_are_not_reused(self, workspace, department):
        _project(workspace, "GSH01", department)
        _project(workspace, "GSH02", department, deleted=True)
        assert next_department_identifier(workspace.id, "GSH") == "GSH03"

    @pytest.mark.django_db
    def test_ignores_identifiers_that_only_share_the_start(self, workspace):
        _project(workspace, "GSHX5")
        _project(workspace, "GSH")
        assert next_department_identifier(workspace.id, "GSH") == "GSH01"

    @pytest.mark.django_db
    def test_counts_unpadded_legacy_identifiers(self, workspace):
        _project(workspace, "GSH9")
        assert next_department_identifier(workspace.id, "GSH") == "GSH10"

    @pytest.mark.django_db
    def test_other_workspaces_are_ignored(self, workspace, create_user):
        other = Workspace.objects.create(name="Other", owner=create_user, slug="other-workspace")
        _project(other, "GSH05")
        assert next_department_identifier(workspace.id, "GSH") == "GSH01"


@pytest.mark.contract
class TestResolveDepartmentIdentifier:
    @pytest.mark.django_db
    def test_custom_identifier_is_kept(self, workspace, department):
        assert resolve_department_identifier(workspace.id, department.id, "STAFFDB") == "STAFFDB"

    @pytest.mark.django_db
    def test_free_auto_identifier_is_kept(self, workspace, department):
        assert resolve_department_identifier(workspace.id, department.id, "GSH05") == "GSH05"

    @pytest.mark.django_db
    def test_blank_without_department_prefix_uses_default_prefix(self, workspace):
        plain = Department.objects.create(workspace=workspace, name="No prefix")
        _project(workspace, "PRJ01")
        assert resolve_department_identifier(workspace.id, plain.id, "") == "PRJ02"
        assert resolve_department_identifier(workspace.id, None, None) == "PRJ02"

    @pytest.mark.django_db
    def test_malformed_department_id_is_ignored(self, workspace):
        assert resolve_department_identifier(workspace.id, "not-a-uuid", "ABC") == "ABC"


@pytest.mark.contract
class TestCreateProjectInDepartment:
    @pytest.mark.django_db
    def test_blank_identifier_is_generated(self, session_client, workspace, department):
        _project(workspace, "GSH01", department)

        response = session_client.post(
            _projects_url(workspace),
            {"name": "スタッフDB", "identifier": "", "department": str(department.id)},
            format="json",
        )

        assert response.status_code == status.HTTP_201_CREATED
        assert response.data["identifier"] == "GSH02"

    @pytest.mark.django_db
    def test_taken_auto_identifier_gets_next_number(self, session_client, workspace, department):
        """Two people opened the form at once; the second save must not fail."""
        _project(workspace, "GSH01", department)

        response = session_client.post(
            _projects_url(workspace),
            {"name": "名刺管理アプリ", "identifier": "GSH01", "department": str(department.id)},
            format="json",
        )

        assert response.status_code == status.HTTP_201_CREATED
        assert response.data["identifier"] == "GSH02"

    @pytest.mark.django_db
    def test_taken_custom_identifier_still_rejected(self, session_client, workspace, department):
        _project(workspace, "STAFFDB")

        response = session_client.post(
            _projects_url(workspace),
            {"name": "スタッフDB 2", "identifier": "STAFFDB", "department": str(department.id)},
            format="json",
        )

        assert response.status_code == status.HTTP_400_BAD_REQUEST

    @pytest.mark.django_db
    def test_blank_identifier_without_department_is_generated(self, session_client, workspace):
        response = session_client.post(_projects_url(workspace), {"name": "採用アシスト", "identifier": ""}, format="json")

        assert response.status_code == status.HTTP_201_CREATED
        assert response.data["identifier"] == "PRJ01"

    @pytest.mark.django_db
    def test_project_without_department_is_unchanged(self, session_client, workspace):
        response = session_client.post(
            _projects_url(workspace), {"name": "採用アシスト", "identifier": "SAIYO"}, format="json"
        )

        assert response.status_code == status.HTTP_201_CREATED
        assert response.data["identifier"] == "SAIYO"


@pytest.mark.contract
class TestNextIdentifierEndpoint:
    @pytest.mark.django_db
    def test_returns_next_identifier(self, session_client, workspace, department):
        _project(workspace, "GSH03", department)

        response = session_client.get(_next_identifier_url(workspace, department))

        assert response.status_code == status.HTTP_200_OK
        assert response.data == {"identifier": "GSH04"}

    @pytest.mark.django_db
    def test_department_without_prefix_returns_null(self, session_client, workspace):
        plain = Department.objects.create(workspace=workspace, name="No prefix")

        response = session_client.get(_next_identifier_url(workspace, plain))

        assert response.status_code == status.HTTP_200_OK
        assert response.data == {"identifier": None}


@pytest.mark.contract
class TestDepartmentPrefixLength:
    @pytest.mark.django_db
    def test_prefix_longer_than_8_is_rejected(self, session_client, workspace):
        response = session_client.post(
            f"/api/workspaces/{workspace.slug}/departments/",
            {"name": "Long prefix", "prefix": "ABCDEFGHI"},
            format="json",
        )

        assert response.status_code == status.HTTP_400_BAD_REQUEST
