# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""
Who is working on what, and how far along it is.

Shared by the team progress page, the "my active projects" home section and the
Slack report. Open counts (backlog/unstarted/started/overdue) are a snapshot of
now; ``completed`` and ``created`` count what happened inside the requested period.
"""

# Python imports
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

# Django imports
from django.db.models import Count, F, Q

# Module imports
from plane.db.models import DepartmentMember, Issue, Project, ProjectMember, WorkspaceMember

OPEN_GROUPS = ["backlog", "unstarted", "started"]
DEFAULT_PERIOD_DAYS = 7
MAX_PERIOD_DAYS = 366


def workspace_zone(workspace):
    try:
        return ZoneInfo(workspace.timezone or "UTC")
    except Exception:
        return ZoneInfo("UTC")


def resolve_period(workspace, start_date=None, end_date=None):
    """
    Turn optional ``YYYY-MM-DD`` strings into an inclusive date range in the workspace's timezone.
    Defaults to the last 7 days ending today. Raises ValueError on bad input.
    """
    today = datetime.now(workspace_zone(workspace)).date()
    end = date.fromisoformat(end_date) if end_date else today
    start = date.fromisoformat(start_date) if start_date else end - timedelta(days=DEFAULT_PERIOD_DAYS - 1)
    if start > end:
        raise ValueError("start_date must be on or before end_date")
    if (end - start).days >= MAX_PERIOD_DAYS:
        raise ValueError(f"The period can be at most {MAX_PERIOD_DAYS} days")
    return start, end


def _period_bounds(workspace, start, end):
    zone = workspace_zone(workspace)
    return datetime.combine(start, time.min, tzinfo=zone), datetime.combine(
        end + timedelta(days=1), time.min, tzinfo=zone
    )


def _counts(since, until, today):
    return {
        "backlog": Count("id", filter=Q(state__group="backlog"), distinct=True),
        "unstarted": Count("id", filter=Q(state__group="unstarted"), distinct=True),
        "started": Count("id", filter=Q(state__group="started"), distinct=True),
        "overdue": Count("id", filter=Q(state__group__in=OPEN_GROUPS, target_date__lt=today), distinct=True),
        "completed": Count(
            "id",
            filter=Q(state__group="completed", completed_at__gte=since, completed_at__lt=until),
            distinct=True,
        ),
        "created": Count("id", filter=Q(created_at__gte=since, created_at__lt=until), distinct=True),
        # Any change during the period, so reports can skip work that did not move
        "updated": Count("id", filter=Q(updated_at__gte=since, updated_at__lt=until), distinct=True),
    }


def _empty_counts():
    return {"backlog": 0, "unstarted": 0, "started": 0, "overdue": 0, "completed": 0, "created": 0, "updated": 0}


def _add_counts(total, row):
    for key in total:
        total[key] += row[key]


def _project_info(project):
    return {
        "id": project.id,
        "name": project.name,
        "identifier": project.identifier,
        "logo_props": project.logo_props,
        "progress": project.progress,
        "department_id": project.department_id,
    }


def build_team_progress(workspace, start, end):
    """Per-member and per-project progress for every active project of the workspace."""
    since, until = _period_bounds(workspace, start, end)
    today = datetime.now(workspace_zone(workspace)).date()
    counts = _counts(since, until, today)

    projects = {
        project.id: project for project in Project.objects.filter(workspace_id=workspace.id, archived_at__isnull=True)
    }
    issues = Issue.issue_objects.filter(workspace_id=workspace.id, project_id__in=list(projects))

    # Per project: everything, assigned or not
    project_rows = {row["project_id"]: row for row in issues.order_by().values("project_id").annotate(**counts)}

    # Per member and project: only issues assigned to the member
    assignment_rows = (
        issues.filter(issue_assignee__deleted_at__isnull=True, issue_assignee__assignee__isnull=False)
        .order_by()
        .values("project_id", member_id=F("issue_assignee__assignee_id"))
        .annotate(**counts)
    )

    workspace_members = (
        WorkspaceMember.objects.filter(workspace_id=workspace.id, is_active=True, member__is_bot=False)
        .select_related("member")
        .order_by("member__display_name")
    )
    member_departments = {}
    for member_id, department_id in DepartmentMember.objects.filter(
        workspace_id=workspace.id, department__deleted_at__isnull=True
    ).values_list("member_id", "department_id"):
        member_departments.setdefault(member_id, []).append(department_id)

    members = {}
    for workspace_member in workspace_members:
        user = workspace_member.member
        members[user.id] = {
            "member_id": user.id,
            "display_name": user.display_name,
            "first_name": user.first_name,
            "last_name": user.last_name,
            "avatar_url": user.avatar_url,
            "role": workspace_member.role,
            "department_ids": member_departments.get(user.id, []),
            "totals": _empty_counts(),
            "projects": [],
        }

    for row in assignment_rows:
        member = members.get(row["member_id"])
        if member is None:
            continue
        stats = {key: row[key] for key in _empty_counts()}
        if not any(stats.values()):
            continue
        _add_counts(member["totals"], stats)
        member["projects"].append({**_project_info(projects[row["project_id"]]), **stats})

    for member in members.values():
        # Most active work first
        member["projects"].sort(key=lambda project: (-project["started"], -project["completed"], project["name"]))

    project_list = []
    summary = _empty_counts()
    for project_id, project in projects.items():
        row = project_rows.get(project_id, {})
        stats = {key: row.get(key, 0) for key in summary}
        _add_counts(summary, stats)
        project_list.append({**_project_info(project), **stats})
    project_list.sort(key=lambda project: (-project["completed"], -project["started"], project["name"]))

    return {
        "start_date": start.isoformat(),
        "end_date": end.isoformat(),
        "summary": {**summary, "active_projects": len(projects), "members": len(members)},
        "projects": project_list,
        "members": list(members.values()),
    }


def build_member_project_progress(workspace, user):
    """The projects the user belongs to, with the user's own open work in each."""
    today = datetime.now(workspace_zone(workspace)).date()
    project_ids = ProjectMember.objects.filter(
        workspace_id=workspace.id,
        member=user,
        is_active=True,
        project__archived_at__isnull=True,
    ).values_list("project_id", flat=True)

    rows = {
        row["project_id"]: row
        for row in Issue.issue_objects.filter(
            project_id__in=project_ids,
            issue_assignee__assignee=user,
            issue_assignee__deleted_at__isnull=True,
        )
        .order_by()
        .values("project_id")
        .annotate(
            backlog=Count("id", filter=Q(state__group="backlog"), distinct=True),
            unstarted=Count("id", filter=Q(state__group="unstarted"), distinct=True),
            started=Count("id", filter=Q(state__group="started"), distinct=True),
            overdue=Count("id", filter=Q(state__group__in=OPEN_GROUPS, target_date__lt=today), distinct=True),
        )
    }

    result = []
    for project_id in project_ids:
        row = rows.get(project_id, {})
        result.append(
            {
                "project_id": project_id,
                "backlog": row.get("backlog", 0),
                "unstarted": row.get("unstarted", 0),
                "started": row.get("started", 0),
                "overdue": row.get("overdue", 0),
            }
        )
    return result


EVALUATION_ITEMS_PER_MEMBER = 100
HIGH_PRIORITIES = ("urgent", "high")


def effective_project_status(project):
    """On hold is set by hand; a project counts as completed when marked so or at 100% progress."""
    if project.status == "on_hold":
        return "on_hold"
    if project.status == "completed" or project.progress >= 100:
        return "completed"
    return "in_progress"


def _workspace_people(workspace):
    member_departments = {}
    for member_id, department_id in DepartmentMember.objects.filter(
        workspace_id=workspace.id, department__deleted_at__isnull=True
    ).values_list("member_id", "department_id"):
        member_departments.setdefault(member_id, []).append(department_id)
    return [
        (workspace_member, member_departments.get(workspace_member.member_id, []))
        for workspace_member in WorkspaceMember.objects.filter(
            workspace_id=workspace.id, is_active=True, member__is_bot=False
        )
        .select_related("member")
        .order_by("member__display_name")
    ]


def build_member_evaluation(workspace, start, end):
    """
    One row per member for judging the work done in the period: how much they completed,
    how much of it was on time or high priority, which projects they lead or are assigned to,
    and the completed work items themselves.
    """
    zone = workspace_zone(workspace)
    since, until = _period_bounds(workspace, start, end)
    today = datetime.now(zone).date()

    # Completed work counts even if the item or its project was archived afterwards
    work_items = Issue.objects.filter(workspace_id=workspace.id, is_draft=False).exclude(state__group="triage")
    assigned = {"issue_assignee__deleted_at__isnull": True, "issue_assignee__assignee__isnull": False}

    completed_rows = (
        work_items.filter(state__group="completed", completed_at__gte=since, completed_at__lt=until, **assigned)
        .order_by("-completed_at")
        .values(
            "id",
            "name",
            "sequence_id",
            "priority",
            "completed_at",
            "target_date",
            "project_id",
            project_identifier=F("project__identifier"),
            project_name=F("project__name"),
            member_id=F("issue_assignee__assignee_id"),
        )
    )

    open_rows = {
        row["member_id"]: row
        for row in Issue.issue_objects.filter(workspace_id=workspace.id, state__group__in=OPEN_GROUPS, **assigned)
        .order_by()
        .values(member_id=F("issue_assignee__assignee_id"))
        .annotate(
            open=Count("id", distinct=True),
            started=Count("id", filter=Q(state__group="started"), distinct=True),
            overdue=Count("id", filter=Q(target_date__lt=today), distinct=True),
        )
    }

    created_counts = dict(
        work_items.filter(created_at__gte=since, created_at__lt=until, created_by__isnull=False)
        .order_by()
        .values("created_by_id")
        .annotate(count=Count("id"))
        .values_list("created_by_id", "count")
    )

    # Projects each member leads or is assigned to
    projects = list(
        Project.objects.filter(workspace_id=workspace.id, archived_at__isnull=True).prefetch_related("assignees")
    )
    member_projects = {}
    for project in projects:
        info = {
            **_project_info(project),
            "priority": project.priority,
            "status": effective_project_status(project),
        }
        if project.project_lead_id:
            member_projects.setdefault(project.project_lead_id, {})[project.id] = {**info, "role": "lead"}
        for user in project.assignees.all():
            member_projects.setdefault(user.id, {}).setdefault(project.id, {**info, "role": "assignee"})

    members = {}
    for workspace_member, department_ids in _workspace_people(workspace):
        user = workspace_member.member
        members[user.id] = {
            "member_id": user.id,
            "display_name": user.display_name,
            "first_name": user.first_name,
            "last_name": user.last_name,
            "avatar_url": user.avatar_url,
            "role": workspace_member.role,
            "department_ids": department_ids,
            "completed": 0,
            "completed_on_time": 0,
            "completed_late": 0,
            "completed_no_due_date": 0,
            "completed_high_priority": 0,
            "completed_projects": 0,
            "created": created_counts.get(user.id, 0),
            "open": open_rows.get(user.id, {}).get("open", 0),
            "started": open_rows.get(user.id, {}).get("started", 0),
            "overdue": open_rows.get(user.id, {}).get("overdue", 0),
            "projects": [],
            "items": [],
            "items_truncated": False,
        }

    for row in completed_rows:
        member = members.get(row["member_id"])
        if member is None:
            continue
        member["completed"] += 1
        completed_on = row["completed_at"].astimezone(zone).date()
        if row["target_date"] is None:
            member["completed_no_due_date"] += 1
            on_time = None
        elif completed_on <= row["target_date"]:
            member["completed_on_time"] += 1
            on_time = True
        else:
            member["completed_late"] += 1
            on_time = False
        if row["priority"] in HIGH_PRIORITIES:
            member["completed_high_priority"] += 1
        if len(member["items"]) >= EVALUATION_ITEMS_PER_MEMBER:
            member["items_truncated"] = True
            continue
        member["items"].append(
            {
                "id": row["id"],
                "name": row["name"],
                "sequence_id": row["sequence_id"],
                "priority": row["priority"],
                "completed_at": row["completed_at"],
                "target_date": row["target_date"],
                "on_time": on_time,
                "project_id": row["project_id"],
                "project_identifier": row["project_identifier"],
                "project_name": row["project_name"],
            }
        )

    for member_id, by_project in member_projects.items():
        member = members.get(member_id)
        if member is None:
            continue
        member["projects"] = sorted(
            by_project.values(), key=lambda project: (project["role"] != "lead", project["name"])
        )
        member["completed_projects"] = sum(1 for project in by_project.values() if project["status"] == "completed")

    return {
        "start_date": start.isoformat(),
        "end_date": end.isoformat(),
        "members": list(members.values()),
    }
