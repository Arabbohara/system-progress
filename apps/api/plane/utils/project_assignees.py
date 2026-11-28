# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""
A project's assignees (staff in charge) are separate from its members (access),
but every assignee needs access, so assigning someone also makes them a member.
"""

from plane.db.models import ProjectMember
from plane.utils.department_access import MEMBER, _workspace_role, resolve_project_role


def ensure_assignee_memberships(project):
    """Make every assignee an active project member; the membership is manual so department changes keep it."""
    for member_id in project.assignees.values_list("id", flat=True):
        role = resolve_project_role(MEMBER, _workspace_role(project.workspace_id, member_id))
        project_member = ProjectMember.objects.filter(project=project, member_id=member_id).first()
        if project_member is None:
            ProjectMember.objects.create(
                project=project, workspace_id=project.workspace_id, member_id=member_id, role=role
            )
        elif not project_member.is_active:
            project_member.is_active = True
            project_member.role = role
            project_member.source_department = None
            project_member.save(update_fields=["is_active", "role", "source_department", "updated_at"])
        elif project_member.source_department_id is not None:
            project_member.source_department = None
            project_member.save(update_fields=["source_department", "updated_at"])
