/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IUserLite, TProject, TProjectPriority, TProjectStatus, TProjectStatusTab } from "@plane/types";

// In the order the team asked for: completed, in progress, on hold, all
export const PROJECT_STATUS_TABS: TProjectStatusTab[] = ["completed", "in_progress", "on_hold", "all"];

export const PROJECT_PRIORITIES: TProjectPriority[] = ["urgent", "high", "medium", "low", "none"];

/** Lower sorts first: urgent, high, medium, low, none */
export const projectPriorityRank = (project: TProject) =>
  PROJECT_PRIORITIES.indexOf(project.priority ?? "none") === -1
    ? PROJECT_PRIORITIES.length
    : PROJECT_PRIORITIES.indexOf(project.priority ?? "none");

/** On hold is set by hand; a project is completed when marked so or when its progress reaches 100% */
export const getEffectiveProjectStatus = (project: TProject): TProjectStatus => {
  if (project.status === "on_hold") return "on_hold";
  if (project.status === "completed" || (project.progress ?? 0) >= 100) return "completed";
  return "in_progress";
};

export const matchesProjectStatusTab = (project: TProject, tab: TProjectStatusTab) =>
  tab === "all" || getEffectiveProjectStatus(project) === tab;

export const getProjectLeadId = (project: TProject): string | undefined =>
  typeof project.project_lead === "string"
    ? project.project_lead
    : ((project.project_lead as IUserLite | null | undefined)?.id ?? undefined);

/** The lead first, then the other assignees */
export const getProjectPeopleIds = (project: TProject): string[] => {
  const leadId = getProjectLeadId(project);
  const assignees = (project.assignee_ids ?? []).filter((id) => id !== leadId);
  return leadId ? [leadId, ...assignees] : assignees;
};
