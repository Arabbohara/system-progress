# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""
Admins choose a member's department access (view / edit / admin) when inviting them
or later from the members list. View access is the guest role, and it turns on
"guests see every work item" for the department's projects.
"""

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from plane.authentication.utils.workspace_project_join import process_workspace_project_invitations
from plane.db.models import (
    Department,
    DepartmentMember,
    Project,
    ProjectMember,
    User,
    WorkspaceMember,
    WorkspaceMemberInvite,
)

ADMIN, MEMBER, GUEST = 20, 15, 5


def _make_user(email: str) -> User:
    local_part = email.split("@")[0]
    user = User.objects.create(email=email, username=local_part, first_name=local_part)
    user.set_password("test-password")
    user.save()
    return user


def _client(user: User) -> APIClient:
    client = APIClient()
    client.force_authenticate(user=user)
    return client


def _access_url(workspace, member) -> str:
    return f"/api/workspaces/{workspace.slug}/members/{member.id}/departments/"


def _project_role(project, user):
    membership = ProjectMember.objects.filter(project=project, member=user, is_active=True).first()
    return membership.role if membership else None


@pytest.fixture(autouse=True)
def no_background_tasks(mocker):
    mocker.patch("plane.app.views.workspace.invite.workspace_invitation.delay")
    mocker.patch("plane.app.views.workspace.invite.track_event.delay")
    mocker.patch("plane.authentication.utils.workspace_project_join.track_event.delay")


@pytest.fixture
def sales(db, workspace, create_user):
    department = Department.objects.create(workspace=workspace, name="Sales", prefix="SLS")
    department.project = Project.objects.create(
        name="Sales CRM", identifier="SLS01", workspace=workspace, department=department, created_by=create_user
    )
    return department


@pytest.fixture
def logistics(db, workspace, create_user):
    department = Department.objects.create(workspace=workspace, name="Logistics", prefix="LOG")
    department.project = Project.objects.create(
        name="Routing", identifier="LOG01", workspace=workspace, department=department, created_by=create_user
    )
    return department


@pytest.fixture
def staff(db, workspace):
    user = _make_user("staff@vegecoop.co.jp")
    WorkspaceMember.objects.create(workspace=workspace, member=user, role=MEMBER, is_active=True)
    return user


@pytest.mark.contract
class TestSetMemberDepartmentAccess:
    @pytest.mark.django_db
    def test_grants_each_department_with_its_role(self, session_client, workspace, staff, sales, logistics):
        response = session_client.put(
            _access_url(workspace, staff),
            {
                "departments": [
                    {"department_id": str(sales.id), "role": MEMBER},
                    {"department_id": str(logistics.id), "role": GUEST},
                ]
            },
            format="json",
        )

        assert response.status_code == status.HTTP_200_OK
        assert len(response.data) == 2
        assert _project_role(sales.project, staff) == MEMBER
        assert _project_role(logistics.project, staff) == GUEST
        # Admin-assigned access covers every project, including private ones
        assert all(dm.full_access for dm in DepartmentMember.objects.filter(member=staff))

    @pytest.mark.django_db
    def test_view_access_shows_guests_every_work_item(self, session_client, workspace, staff, sales):
        assert sales.project.guest_view_all_features is False

        session_client.put(
            _access_url(workspace, staff),
            {"departments": [{"department_id": str(sales.id), "role": GUEST}]},
            format="json",
        )

        sales.project.refresh_from_db()
        assert sales.project.guest_view_all_features is True

    @pytest.mark.django_db
    def test_changing_role_updates_project_role(self, session_client, workspace, staff, sales):
        url = _access_url(workspace, staff)
        session_client.put(url, {"departments": [{"department_id": str(sales.id), "role": GUEST}]}, format="json")
        session_client.put(url, {"departments": [{"department_id": str(sales.id), "role": ADMIN}]}, format="json")

        assert _project_role(sales.project, staff) == ADMIN

    @pytest.mark.django_db
    def test_unlisted_department_is_removed(self, session_client, workspace, staff, sales, logistics):
        url = _access_url(workspace, staff)
        session_client.put(
            url,
            {
                "departments": [
                    {"department_id": str(sales.id), "role": MEMBER},
                    {"department_id": str(logistics.id), "role": MEMBER},
                ]
            },
            format="json",
        )

        response = session_client.put(
            url, {"departments": [{"department_id": str(sales.id), "role": MEMBER}]}, format="json"
        )

        assert response.status_code == status.HTTP_200_OK
        assert not DepartmentMember.objects.filter(member=staff, department=logistics).exists()
        assert _project_role(logistics.project, staff) is None
        assert _project_role(sales.project, staff) == MEMBER

    @pytest.mark.django_db
    def test_manual_project_membership_survives_removal(self, session_client, workspace, staff, sales):
        ProjectMember.objects.create(project=sales.project, workspace=workspace, member=staff, role=MEMBER)

        session_client.put(_access_url(workspace, staff), {"departments": []}, format="json")

        assert _project_role(sales.project, staff) == MEMBER

    @pytest.mark.django_db
    def test_self_joined_membership_becomes_full_access(self, session_client, workspace, staff, sales):
        DepartmentMember.objects.create(
            workspace=workspace, department=sales, member=staff, role=MEMBER, full_access=False
        )

        session_client.put(
            _access_url(workspace, staff),
            {"departments": [{"department_id": str(sales.id), "role": MEMBER}]},
            format="json",
        )

        assert DepartmentMember.objects.get(member=staff, department=sales).full_access is True

    @pytest.mark.django_db
    @pytest.mark.parametrize(
        "departments",
        [
            "not-a-list",
            [{"department_id": "00000000-0000-0000-0000-000000000000", "role": MEMBER}],
            [{"department_id": "not-a-uuid", "role": MEMBER}],
        ],
    )
    def test_rejects_invalid_departments(self, session_client, workspace, staff, departments):
        response = session_client.put(_access_url(workspace, staff), {"departments": departments}, format="json")

        assert response.status_code == status.HTTP_400_BAD_REQUEST

    @pytest.mark.django_db
    def test_rejects_invalid_role(self, session_client, workspace, staff, sales):
        response = session_client.put(
            _access_url(workspace, staff),
            {"departments": [{"department_id": str(sales.id), "role": 99}]},
            format="json",
        )

        assert response.status_code == status.HTTP_400_BAD_REQUEST

    @pytest.mark.django_db
    def test_rejects_non_member(self, session_client, workspace, sales):
        outsider = _make_user("outsider@vegecoop.co.jp")

        response = session_client.put(
            _access_url(workspace, outsider),
            {"departments": [{"department_id": str(sales.id), "role": MEMBER}]},
            format="json",
        )

        assert response.status_code == status.HTTP_400_BAD_REQUEST

    @pytest.mark.django_db
    def test_only_workspace_admins_can_set_access(self, workspace, staff, sales):
        response = _client(staff).put(
            _access_url(workspace, staff),
            {"departments": [{"department_id": str(sales.id), "role": ADMIN}]},
            format="json",
        )

        assert response.status_code == status.HTTP_403_FORBIDDEN
        assert not DepartmentMember.objects.filter(member=staff).exists()


@pytest.mark.contract
class TestInviteWithDepartmentAccess:
    def _invite(self, session_client, workspace, email, departments):
        return session_client.post(
            f"/api/workspaces/{workspace.slug}/invitations/",
            {"emails": [{"email": email, "role": MEMBER}], "departments": departments},
            format="json",
        )

    @pytest.mark.django_db
    def test_invite_stores_department_access(self, session_client, workspace, sales):
        response = self._invite(
            session_client, workspace, "new@vegecoop.co.jp", [{"department_id": str(sales.id), "role": GUEST}]
        )

        assert response.status_code == status.HTTP_200_OK
        invite = WorkspaceMemberInvite.objects.get(email="new@vegecoop.co.jp")
        assert invite.departments == [{"department_id": str(sales.id), "role": GUEST}]

    @pytest.mark.django_db
    def test_invite_rejects_unknown_department(self, session_client, workspace):
        response = self._invite(
            session_client,
            workspace,
            "new@vegecoop.co.jp",
            [{"department_id": "00000000-0000-0000-0000-000000000000", "role": MEMBER}],
        )

        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert not WorkspaceMemberInvite.objects.filter(email="new@vegecoop.co.jp").exists()

    @pytest.mark.django_db
    def test_accepting_in_app_grants_department_access(self, session_client, workspace, sales, logistics):
        self._invite(
            session_client,
            workspace,
            "new@vegecoop.co.jp",
            [
                {"department_id": str(sales.id), "role": MEMBER},
                {"department_id": str(logistics.id), "role": GUEST},
            ],
        )
        invite = WorkspaceMemberInvite.objects.get(email="new@vegecoop.co.jp")
        new_user = _make_user("new@vegecoop.co.jp")

        response = _client(new_user).post(
            "/api/users/me/workspaces/invitations/", {"invitations": [str(invite.id)]}, format="json"
        )

        assert response.status_code == status.HTTP_204_NO_CONTENT
        assert _project_role(sales.project, new_user) == MEMBER
        assert _project_role(logistics.project, new_user) == GUEST

    @pytest.mark.django_db
    def test_signup_after_accepting_grants_department_access(self, session_client, workspace, sales):
        self._invite(
            session_client, workspace, "later@vegecoop.co.jp", [{"department_id": str(sales.id), "role": ADMIN}]
        )
        WorkspaceMemberInvite.objects.filter(email="later@vegecoop.co.jp").update(accepted=True)
        new_user = _make_user("later@vegecoop.co.jp")

        process_workspace_project_invitations(new_user)

        assert _project_role(sales.project, new_user) == ADMIN
        # The invite is consumed, so a later login cannot re-grant access an admin removed
        assert not WorkspaceMemberInvite.objects.filter(email="later@vegecoop.co.jp").exists()

    @pytest.mark.django_db
    def test_department_deleted_before_acceptance_is_skipped(self, session_client, workspace, sales, logistics):
        self._invite(
            session_client,
            workspace,
            "new@vegecoop.co.jp",
            [
                {"department_id": str(sales.id), "role": MEMBER},
                {"department_id": str(logistics.id), "role": MEMBER},
            ],
        )
        logistics.delete()
        invite = WorkspaceMemberInvite.objects.get(email="new@vegecoop.co.jp")
        new_user = _make_user("new@vegecoop.co.jp")

        response = _client(new_user).post(
            "/api/users/me/workspaces/invitations/", {"invitations": [str(invite.id)]}, format="json"
        )

        assert response.status_code == status.HTTP_204_NO_CONTENT
        assert _project_role(sales.project, new_user) == MEMBER
        assert not DepartmentMember.objects.filter(member=new_user, department=logistics).exists()
