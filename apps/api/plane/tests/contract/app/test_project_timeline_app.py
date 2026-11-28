# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""
The project list carries each project's work-item date span (earliest start date,
latest due date), which the web app draws as bars on the timeline by lead.
"""

from datetime import date

import pytest
from django.utils import timezone
from rest_framework import status

from plane.db.models import Issue, Project, ProjectMember, State

ADMIN = 20


@pytest.fixture
def project(db, workspace, create_user):
    project = Project.objects.create(name="スタッフDB", identifier="GSH01", workspace=workspace)
    ProjectMember.objects.create(project=project, workspace=workspace, member=create_user, role=ADMIN)
    return project


@pytest.fixture
def state(project, workspace):
    return State.objects.create(name="Todo", project=project, workspace=workspace, group="unstarted")


def _issue(project, state, **fields):
    return Issue.objects.create(name="Issue", workspace=project.workspace, project=project, state=state, **fields)


def _listed(session_client, workspace, project):
    response = session_client.get(f"/api/workspaces/{workspace.slug}/projects/")
    assert response.status_code == status.HTTP_200_OK
    return next(item for item in response.data if str(item["id"]) == str(project.id))


@pytest.mark.contract
class TestProjectTimelineSpan:
    @pytest.mark.django_db
    def test_span_covers_earliest_start_and_latest_due(self, session_client, workspace, project, state):
        _issue(project, state, start_date=date(2026, 10, 5), target_date=date(2026, 11, 1))
        _issue(project, state, start_date=date(2026, 9, 20), target_date=date(2026, 12, 15))
        _issue(project, state)

        item = _listed(session_client, workspace, project)

        assert str(item["timeline_start"]) == "2026-09-20"
        assert str(item["timeline_end"]) == "2026-12-15"

    @pytest.mark.django_db
    def test_project_without_dated_work_items_has_no_span(self, session_client, workspace, project, state):
        _issue(project, state)

        item = _listed(session_client, workspace, project)

        assert item["timeline_start"] is None
        assert item["timeline_end"] is None

    @pytest.mark.django_db
    def test_archived_and_deleted_work_items_are_ignored(self, session_client, workspace, project, state):
        _issue(project, state, start_date=date(2026, 10, 1), target_date=date(2026, 10, 31))
        _issue(project, state, start_date=date(2025, 1, 1), archived_at=date(2026, 1, 1))
        deleted = _issue(project, state, target_date=date(2027, 6, 1))
        deleted.deleted_at = timezone.now()
        deleted.save(update_fields=["deleted_at"])

        item = _listed(session_client, workspace, project)

        assert str(item["timeline_start"]) == "2026-10-01"
        assert str(item["timeline_end"]) == "2026-10-31"
