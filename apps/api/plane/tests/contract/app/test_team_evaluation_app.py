# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""
The evaluation view of team progress: one row per member with what they completed in
the period (on time, late, high priority), their open work, the projects they lead or
are assigned to, and the completed work items themselves.
"""

from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from plane.db.models import Issue, IssueAssignee, Project, State, User, WorkspaceMember

URL = "/api/workspaces/{slug}/team-progress/evaluation/"


def _make_user(email: str) -> User:
    local_part = email.split("@")[0]
    return User.objects.create(email=email, username=local_part, first_name=local_part)


@pytest.fixture
def staff(db, workspace):
    user = _make_user("eval-staff@vegecoop.co.jp")
    WorkspaceMember.objects.create(workspace=workspace, member=user, role=15, is_active=True)
    return user


@pytest.fixture
def project(db, workspace, create_user):
    return Project.objects.create(name="スタッフDB", identifier="GSH01", workspace=workspace, created_by=create_user)


@pytest.fixture
def states(project, workspace):
    return {
        group: State.objects.create(name=group, project=project, workspace=workspace, group=group)
        for group in ("backlog", "started", "completed")
    }


def _issue(project, state, assignee, **fields):
    issue = Issue.objects.create(name="Task", workspace=project.workspace, project=project, state=state, **fields)
    IssueAssignee.objects.create(issue=issue, assignee=assignee, project=project, workspace=project.workspace)
    return issue


def _complete(issue, when):
    Issue.objects.filter(pk=issue.pk).update(completed_at=when)


def _today(workspace):
    return datetime.now(ZoneInfo(workspace.timezone or "UTC")).date()


def _row(response, user):
    return next(member for member in response.data["members"] if member["member_id"] == user.id)


@pytest.mark.contract
class TestTeamEvaluation:
    @pytest.mark.django_db
    def test_counts_completed_on_time_late_and_high_priority(self, session_client, workspace, project, states, staff):
        today = _today(workspace)
        now = timezone.now()
        _complete(_issue(project, states["completed"], staff, priority="urgent", target_date=today), now)
        _complete(_issue(project, states["completed"], staff, target_date=today - timedelta(days=3)), now)
        _complete(_issue(project, states["completed"], staff, priority="high"), now)
        # Completed before the period: not counted
        _complete(_issue(project, states["completed"], staff), now - timedelta(days=30))

        response = session_client.get(URL.format(slug=workspace.slug))

        assert response.status_code == status.HTTP_200_OK
        row = _row(response, staff)
        assert row["completed"] == 3
        assert row["completed_on_time"] == 1
        assert row["completed_late"] == 1
        assert row["completed_no_due_date"] == 1
        assert row["completed_high_priority"] == 2
        assert len(row["items"]) == 3
        assert {item["on_time"] for item in row["items"]} == {True, False, None}
        assert row["items"][0]["project_identifier"] == "GSH01"

    @pytest.mark.django_db
    def test_archived_completed_work_still_counts(self, session_client, workspace, project, states, staff):
        issue = _issue(project, states["completed"], staff)
        _complete(issue, timezone.now())
        Issue.objects.filter(pk=issue.pk).update(archived_at=date.today())

        row = _row(session_client.get(URL.format(slug=workspace.slug)), staff)

        assert row["completed"] == 1

    @pytest.mark.django_db
    def test_open_and_overdue_work(self, session_client, workspace, project, states, staff):
        _issue(project, states["started"], staff, target_date=_today(workspace) - timedelta(days=1))
        _issue(project, states["backlog"], staff)

        row = _row(session_client.get(URL.format(slug=workspace.slug)), staff)

        assert row["open"] == 2
        assert row["started"] == 1
        assert row["overdue"] == 1

    @pytest.mark.django_db
    def test_lists_projects_led_and_assigned(self, session_client, workspace, project, staff, create_user):
        project.project_lead = staff
        project.save(update_fields=["project_lead"])
        done = Project.objects.create(
            name="名刺管理アプリ", identifier="GSH02", workspace=workspace, progress=100, priority="high"
        )
        done.assignees.add(staff)

        row = _row(session_client.get(URL.format(slug=workspace.slug)), staff)

        assert [(item["identifier"], item["role"]) for item in row["projects"]] == [("GSH01", "lead"), ("GSH02", "assignee")]
        assert row["projects"][1]["status"] == "completed"
        assert row["projects"][1]["priority"] == "high"
        assert row["completed_projects"] == 1

    @pytest.mark.django_db
    def test_members_without_work_are_listed_with_zeroes(self, session_client, workspace, staff):
        row = _row(session_client.get(URL.format(slug=workspace.slug)), staff)

        assert row["completed"] == 0
        assert row["projects"] == []
        assert row["items"] == []

    @pytest.mark.django_db
    def test_invalid_period_is_rejected(self, session_client, workspace):
        response = session_client.get(
            URL.format(slug=workspace.slug), {"start_date": "2026-11-10", "end_date": "2026-11-01"}
        )

        assert response.status_code == status.HTTP_400_BAD_REQUEST

    @pytest.mark.django_db
    def test_only_workspace_admins(self, workspace, staff):
        client = APIClient()
        client.force_authenticate(user=staff)

        response = client.get(URL.format(slug=workspace.slug))

        assert response.status_code == status.HTTP_403_FORBIDDEN
