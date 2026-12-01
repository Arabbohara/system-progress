/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import { observer } from "mobx-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Avatar } from "@makeplane/propel/components/avatar";
import { ChevronDownOutline, ChevronRightOutline } from "@makeplane/propel/icons";
// plane imports
import { useTranslation } from "@plane/i18n";
import { Logo } from "@plane/blocks/emoji-icon-picker";
import { getFileURL } from "@plane/utils";
import { PriorityIcon } from "@plane/blocks/icons";
// hooks
import { useDepartment } from "@/hooks/store/use-department";
import { useMember } from "@/hooks/store/use-member";
import { useProject } from "@/hooks/store/use-project";
import { useProjectFilter } from "@/hooks/store/use-project-filter";
import { useDepartmentProjectGroups } from "@/hooks/use-department-project-groups";
// local imports
import { getProjectPeopleIds } from "@/store/project/project-status";
import { ProjectLeadTimeline } from "./lead-timeline";

type TSummaryView = "departments" | "lead_timeline";
const VIEW_STORAGE_KEY = "project_department_summary_view";

const readStoredView = (): TSummaryView => {
  try {
    return localStorage.getItem(VIEW_STORAGE_KEY) === "lead_timeline" ? "lead_timeline" : "departments";
  } catch {
    return "departments";
  }
};

export const ProjectDepartmentSummary = observer(function ProjectDepartmentSummary() {
  const { workspaceSlug } = useParams();
  const { t } = useTranslation();
  const { filteredProjectIds } = useProject();
  const { departmentFilter } = useProjectFilter();
  const { fetchDepartments } = useDepartment();
  const { getUserDetails } = useMember();
  const [collapsedDepartments, setCollapsedDepartments] = useState<Set<string>>(new Set());
  const [view, setView] = useState<TSummaryView>(readStoredView);

  const changeView = (next: TSummaryView) => {
    setView(next);
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, next);
    } catch {
      // Storage unavailable (private mode): the choice just isn't remembered
    }
  };

  useEffect(() => {
    if (workspaceSlug) fetchDepartments(workspaceSlug.toString());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceSlug]);

  const departmentGroups = useDepartmentProjectGroups();

  const toggleDepartment = (departmentId: string) => {
    setCollapsedDepartments((prev) => {
      const next = new Set(prev);
      if (next.has(departmentId)) next.delete(departmentId);
      else next.add(departmentId);
      return next;
    });
  };

  // One department is still worth listing when it was picked from the sidebar
  if (departmentGroups.length === 0 || (departmentGroups.length === 1 && departmentFilter === null)) return null;

  const totalProjects = filteredProjectIds?.length ?? 0;

  return (
    <div className="mx-auto w-full max-w-[1400px] px-page-x pt-page-y">
      <div className="rounded-md border border-subtle">
        <div className="flex items-center justify-between border-b border-subtle px-4 py-3">
          <span className="flex items-center gap-3">
            <span className="text-14 font-medium text-primary">{t("project_departments.title")}</span>
            <span className="flex rounded-md bg-surface-2 p-0.5 text-12 print:hidden">
              {(["departments", "lead_timeline"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => changeView(option)}
                  className={
                    view === option
                      ? "shadow-sm rounded-sm bg-surface-1 px-2 py-0.5 font-medium text-primary"
                      : "rounded-sm px-2 py-0.5 text-secondary hover:text-primary"
                  }
                >
                  {t(
                    option === "departments"
                      ? "project_departments.view_departments"
                      : "project_departments.view_lead_timeline"
                  )}
                </button>
              ))}
            </span>
          </span>
          <span className="text-13 text-secondary">
            {t("project_departments.total_projects", { count: totalProjects })}
          </span>
        </div>
        {view === "lead_timeline" ? (
          <ProjectLeadTimeline />
        ) : (
          <div className="divide-y divide-subtle">
            {departmentGroups.map(({ departmentId, departmentName, projects, averageProgress }) => {
              const isCollapsed = collapsedDepartments.has(departmentId);
              return (
                <div key={departmentId || "__no_department__"}>
                  <button
                    type="button"
                    onClick={() => toggleDepartment(departmentId)}
                    className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left hover:bg-surface-1"
                  >
                    <span className="flex items-center gap-2">
                      {isCollapsed ? (
                        <ChevronRightOutline className="h-3.5 w-3.5 flex-shrink-0 text-tertiary" />
                      ) : (
                        <ChevronDownOutline className="h-3.5 w-3.5 flex-shrink-0 text-tertiary" />
                      )}
                      <span className="text-15 font-semibold text-primary">{departmentName}</span>
                    </span>
                    <span className="flex items-center gap-3">
                      <span className="flex items-center gap-1.5">
                        <span className="h-1.5 w-16 overflow-hidden rounded-full bg-surface-2">
                          <span
                            className="block h-full rounded-full bg-accent-primary"
                            style={{ width: `${averageProgress}%` }}
                          />
                        </span>
                        <span className="w-8 text-right text-12 text-secondary">{averageProgress}%</span>
                      </span>
                      <span className="rounded-full bg-surface-2 px-2 py-0.5 text-12 text-secondary">
                        {t("project_departments.total_projects", { count: projects.length })}
                      </span>
                    </span>
                  </button>
                  {!isCollapsed && (
                    <div className="pb-2">
                      {projects.map((project) => {
                        const people = getProjectPeopleIds(project).flatMap((userId) => {
                          const user = getUserDetails(userId);
                          return user ? [user] : [];
                        });
                        const [lead, ...others] = people;
                        return (
                          <div
                            key={project.id}
                            className="flex items-center gap-2 py-1.5 pr-4 pl-10 text-13 text-secondary hover:bg-surface-1"
                          >
                            <Link
                              href={`/${workspaceSlug}/projects/${project.id}/issues`}
                              className="flex min-w-0 flex-1 items-center gap-2 hover:text-primary"
                            >
                              <Logo logo={project.logo_props} size={14} />
                              <span
                                className="font-mono w-24 flex-shrink-0 truncate text-12 font-medium text-tertiary"
                                title={project.identifier}
                              >
                                {project.identifier}
                              </span>
                              <span className="flex-1 truncate">{project.name}</span>
                            </Link>
                            <span className="flex w-28 flex-shrink-0 items-center gap-1.5 text-12">
                              {project.priority && project.priority !== "none" && (
                                <span
                                  className="flex items-center gap-1 text-secondary"
                                  title={t("project_fields.priority")}
                                >
                                  <PriorityIcon priority={project.priority} className="size-3" />
                                  {t(project.priority)}
                                </span>
                              )}
                              {project.priority_order != null && (
                                <span
                                  className="rounded-sm bg-accent-subtle px-1 text-11 text-accent-primary"
                                  title={t("project_fields.priority_order")}
                                >
                                  #{project.priority_order}
                                </span>
                              )}
                            </span>
                            <span
                              className="w-32 flex-shrink-0 truncate text-12 text-tertiary"
                              title={
                                project.requester ? `${t("project_fields.requester")}: ${project.requester}` : undefined
                              }
                            >
                              {project.requester ? `${t("project_fields.requester")}: ${project.requester}` : ""}
                            </span>
                            {lead ? (
                              <span className="flex w-48 flex-shrink-0 items-center gap-1">
                                <Link
                                  href={`/${workspaceSlug}/profile/${lead.id}`}
                                  className="flex min-w-0 items-center gap-1.5 rounded-sm text-12 text-secondary hover:text-primary hover:underline"
                                  title={lead.display_name}
                                >
                                  <Avatar
                                    alt={lead.display_name}
                                    fallback={lead.display_name?.[0]?.toUpperCase()}
                                    src={getFileURL(lead.avatar_url)}
                                    size="sm"
                                  />
                                  <span className="truncate">{lead.display_name}</span>
                                </Link>
                                {others.slice(0, 3).map((user) => (
                                  <Link
                                    key={user.id}
                                    href={`/${workspaceSlug}/profile/${user.id}`}
                                    className="flex-shrink-0 rounded-full hover:opacity-80"
                                    title={user.display_name}
                                  >
                                    <Avatar
                                      alt={user.display_name}
                                      fallback={user.display_name?.[0]?.toUpperCase()}
                                      src={getFileURL(user.avatar_url)}
                                      size="sm"
                                    />
                                  </Link>
                                ))}
                                {others.length > 3 && (
                                  <span
                                    className="flex-shrink-0 text-11 text-tertiary"
                                    title={others
                                      .slice(3)
                                      .map((user) => user.display_name)
                                      .join(", ")}
                                  >
                                    +{others.length - 3}
                                  </span>
                                )}
                              </span>
                            ) : (
                              <span className="w-48 flex-shrink-0 text-12 text-placeholder">—</span>
                            )}
                            <span className="h-1.5 w-16 flex-shrink-0 overflow-hidden rounded-full bg-surface-2">
                              <span
                                className="block h-full rounded-full bg-accent-primary"
                                style={{ width: `${project.progress ?? 0}%` }}
                              />
                            </span>
                            <span className="w-8 flex-shrink-0 text-right text-12 text-secondary">
                              {project.progress ?? 0}%
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
});
