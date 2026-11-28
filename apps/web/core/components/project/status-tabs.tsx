/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// plane imports
import { useTranslation } from "@plane/i18n";
import type { TProjectStatusTab } from "@plane/types";
import { cn } from "@plane/utils";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useProjectFilter } from "@/hooks/store/use-project-filter";
// store helpers
import { matchesProjectStatusTab, PROJECT_STATUS_TABS } from "@/store/project/project-status";

/** Completed / In progress / On hold / All tabs above the projects list */
export const ProjectStatusTabs = observer(function ProjectStatusTabs() {
  const { t } = useTranslation();
  const { workspaceProjectIds, getProjectById } = useProject();
  const { statusTab, updateStatusTab, departmentFilter } = useProjectFilter();

  const projects = (workspaceProjectIds ?? []).flatMap((projectId) => {
    const project = getProjectById(projectId);
    if (!project) return [];
    if (departmentFilter !== null && (project.department ?? "") !== departmentFilter) return [];
    return [project];
  });
  const countFor = (tab: TProjectStatusTab) =>
    projects.filter((project) => matchesProjectStatusTab(project, tab)).length;

  return (
    <div className="mx-auto w-full max-w-[1400px] px-page-x pt-page-y print:hidden">
      <div role="tablist" className="flex gap-1 border-b border-subtle">
        {PROJECT_STATUS_TABS.map((tab) => {
          const isActive = statusTab === tab;
          return (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => updateStatusTab(tab)}
              className={cn(
                "-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-13 font-medium transition-colors",
                isActive
                  ? "border-accent-primary text-primary"
                  : "border-transparent text-tertiary hover:text-secondary"
              )}
            >
              {t(`project_status.${tab}`)}
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-11",
                  isActive ? "bg-accent-subtle text-accent-primary" : "bg-surface-2 text-tertiary"
                )}
              >
                {countFor(tab)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
});
