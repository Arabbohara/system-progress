# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""
Department-based project identifiers.

A project created in a department with a prefix gets the identifier
``<PREFIX><NN>``, e.g. ``GSH01``. The number is one more than the highest
number already used with that prefix in the workspace, counting deleted and
archived projects too, so a printed identifier is never reused for a
different project.
"""

import re

from django.core.exceptions import ValidationError

from plane.db.models import Department, Project

# Minimum width of the numeric part (GSH01 rather than GSH1) so identifiers sort naturally
IDENTIFIER_NUMBER_WIDTH = 2
# Used for a blank identifier when the project has no department prefix
DEFAULT_IDENTIFIER_PREFIX = "PRJ"


def department_identifier_pattern(prefix: str) -> re.Pattern:
    return re.compile(rf"^{re.escape(prefix)}(\d+)$")


def next_department_identifier(workspace_id, prefix: str) -> str:
    prefix = (prefix or "").strip().upper()
    pattern = department_identifier_pattern(prefix)
    identifiers = Project.all_objects.filter(
        workspace_id=workspace_id, identifier__startswith=prefix
    ).values_list("identifier", flat=True)

    highest = 0
    for identifier in identifiers:
        match = pattern.match(identifier)
        if match:
            highest = max(highest, int(match.group(1)))

    return f"{prefix}{str(highest + 1).zfill(IDENTIFIER_NUMBER_WIDTH)}"


def resolve_department_identifier(workspace_id, department_id, identifier: str | None) -> str:
    """
    Return the identifier a new project should be created with.

    A blank identifier is generated: ``<department prefix><NN>``, or ``PRJ<NN>`` when the
    project has no department or the department has no prefix. An auto-generated
    identifier (``<PREFIX><digits>``) that another project took in the meantime gets the
    next number. Any other identifier is returned unchanged.
    """
    identifier = (identifier or "").strip().upper()

    prefix = ""
    if department_id:
        try:
            department = Department.objects.filter(pk=department_id, workspace_id=workspace_id).first()
        except (ValueError, ValidationError):
            # Malformed id: leave it to the serializer to report
            department = None
        prefix = (department.prefix or "").strip().upper() if department else ""

    if not identifier:
        return next_department_identifier(workspace_id, prefix or DEFAULT_IDENTIFIER_PREFIX)

    if prefix and department_identifier_pattern(prefix).match(identifier):
        taken = Project.objects.filter(workspace_id=workspace_id, identifier=identifier).exists()
        if taken:
            return next_department_identifier(workspace_id, prefix)

    return identifier
