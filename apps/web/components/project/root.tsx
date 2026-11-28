/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useEffect } from "react";
import { observer } from "mobx-react";
import Link from "next/link";
import { useParams, usePathname, useSearchParams } from "next/navigation";
import { CloseOutline } from "@makeplane/propel/icons";
// plane imports
import { useTranslation } from "@plane/i18n";
import type { TProjectAppliedDisplayFilterKeys, TProjectFilters } from "@plane/types";
import { calculateTotalFilters } from "@plane/utils";
// components
import { PageHead } from "@/components/core/page-title";
// hooks
import { useDepartment } from "@/hooks/store/use-department";
import { useProject } from "@/hooks/store/use-project";
import { useProjectFilter } from "@/hooks/store/use-project-filter";
import { useWorkspace } from "@/hooks/store/use-workspace";
// local imports
import { ProjectAppliedFiltersList } from "./applied-filters";
import { ProjectCardList } from "./card-list";
import { ProjectDepartmentSummary } from "./department-summary";
import { ProjectStatusTabs } from "./status-tabs";

export const ProjectRoot = observer(function ProjectRoot() {
  const { currentWorkspace } = useWorkspace();
  const { workspaceSlug } = useParams();
  const pathname = usePathname();
  const { t } = useTranslation();
  // store
  const { totalProjectIds, filteredProjectIds } = useProject();
  const {
    currentWorkspaceFilters,
    currentWorkspaceAppliedDisplayFilters,
    clearAllFilters,
    clearAllAppliedDisplayFilters,
    updateFilters,
    updateDisplayFilters,
    departmentFilter,
    updateDepartmentFilter,
  } = useProjectFilter();
  const { getDepartmentById } = useDepartment();
  const searchParams = useSearchParams();
  // ?department=<id> comes from clicking a department in the sidebar; "none" = projects without one
  const departmentParam = searchParams.get("department");
  // derived values
  const pageTitle = currentWorkspace?.name
    ? `${currentWorkspace?.name} - ${t("workspace_projects.label", { count: 2 })}`
    : undefined;

  const isArchived = pathname.includes("/archives");

  const allowedDisplayFilters =
    currentWorkspaceAppliedDisplayFilters?.filter((filter) => filter !== "archived_projects") ?? [];

  const handleRemoveFilter = useCallback(
    (key: keyof TProjectFilters, value: string | null) => {
      if (!workspaceSlug) return;
      let newValues = currentWorkspaceFilters?.[key] ?? [];

      if (!value) newValues = [];
      else newValues = newValues.filter((val) => val !== value);

      updateFilters(workspaceSlug.toString(), { [key]: newValues });
    },
    [currentWorkspaceFilters, updateFilters, workspaceSlug]
  );

  const handleRemoveDisplayFilter = useCallback(
    (key: TProjectAppliedDisplayFilterKeys) => {
      if (!workspaceSlug) return;
      updateDisplayFilters(workspaceSlug.toString(), { [key]: false });
    },
    [updateDisplayFilters, workspaceSlug]
  );

  const handleClearAllFilters = useCallback(() => {
    if (!workspaceSlug) return;
    clearAllFilters(workspaceSlug.toString());
    clearAllAppliedDisplayFilters(workspaceSlug.toString());
    if (isArchived) updateDisplayFilters(workspaceSlug.toString(), { archived_projects: true });
  }, [clearAllFilters, clearAllAppliedDisplayFilters, updateDisplayFilters, isArchived, workspaceSlug]);

  useEffect(() => {
    updateDepartmentFilter(departmentParam === null ? null : departmentParam === "none" ? "" : departmentParam);
    return () => updateDepartmentFilter(null);
  }, [departmentParam, updateDepartmentFilter]);

  useEffect(() => {
    updateDisplayFilters(workspaceSlug.toString(), { archived_projects: isArchived });
  }, [pathname, workspaceSlug, updateDisplayFilters, isArchived]);

  return (
    <>
      <PageHead title={pageTitle} />
      <div className="flex h-full w-full flex-col">
        {(calculateTotalFilters(currentWorkspaceFilters ?? {}) !== 0 || allowedDisplayFilters.length > 0) && (
          <ProjectAppliedFiltersList
            appliedFilters={currentWorkspaceFilters ?? {}}
            appliedDisplayFilters={allowedDisplayFilters}
            handleClearAllFilters={handleClearAllFilters}
            handleRemoveFilter={handleRemoveFilter}
            handleRemoveDisplayFilter={handleRemoveDisplayFilter}
            filteredProjects={filteredProjectIds?.length ?? 0}
            totalProjects={totalProjectIds?.length ?? 0}
            alwaysAllowEditing
          />
        )}
        {!isArchived && departmentFilter !== null && (
          <div className="mx-auto w-full max-w-[1400px] px-page-x pt-page-y print:hidden">
            <div className="flex items-center gap-2 rounded-md border border-subtle bg-surface-1 px-3 py-2 text-13">
              {departmentFilter && getDepartmentById(departmentFilter)?.color && (
                <span
                  className="size-2 flex-shrink-0 rounded-full"
                  style={{ backgroundColor: getDepartmentById(departmentFilter)?.color ?? undefined }}
                />
              )}
              <span className="font-medium text-primary">
                {t("project_departments.showing_department", {
                  name: departmentFilter ? (getDepartmentById(departmentFilter)?.name ?? "") : t("no_department"),
                })}
              </span>
              <Link
                href={`/${workspaceSlug}/projects/`}
                className="ml-auto flex items-center gap-1 text-12 text-tertiary hover:text-primary"
              >
                <CloseOutline className="size-3.5" />
                {t("project_departments.clear_department")}
              </Link>
            </div>
          </div>
        )}
        {!isArchived && <ProjectStatusTabs />}
        {!isArchived && <ProjectDepartmentSummary />}
        <ProjectCardList />
      </div>
    </>
  );
});
