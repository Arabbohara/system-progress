/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState, useRef, useEffect, useMemo } from "react";
import Link from "next/link";
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import { autoScrollForElements } from "@atlaskit/pragmatic-drag-and-drop-auto-scroll/element";
import { observer } from "mobx-react";
import { useParams, usePathname } from "next/navigation";
import { Ellipsis } from "lucide-react";
import { Disclosure, Transition } from "@headlessui/react";
// plane imports
import { EUserPermissions, EUserPermissionsLevel, PROJECT_TRACKER_ELEMENTS } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
import { PlusIcon, ChevronRightIcon } from "@plane/propel/icons";
import { IconButton } from "@plane/propel/icon-button";
import { TOAST_TYPE, setToast } from "@plane/propel/toast";
import { Tooltip } from "@plane/propel/tooltip";
import { CustomSelect, Loader } from "@plane/ui";
import { copyUrlToClipboard, cn, hexToRgb, orderJoinedProjects } from "@plane/utils";
// components
import { CreateProjectModal } from "@/components/project/create-project-modal";
import { SidebarNavItem } from "@/components/sidebar/sidebar-navigation";
// hooks
import { useAppTheme } from "@/hooks/store/use-app-theme";
import { useCommandPalette } from "@/hooks/store/use-command-palette";
import { useDepartment } from "@/hooks/store/use-department";
import { useProject } from "@/hooks/store/use-project";
import { useUserPermissions } from "@/hooks/store/user";
import { useProjectNavigationPreferences } from "@/hooks/use-navigation-preferences";
// plane web imports
import type { TProject } from "@plane/types";
// local imports
import { SidebarProjectsListItem } from "./projects-list-item";

const ALL_DEPARTMENTS = "__all__";
const DEPARTMENT_FILTER_STORAGE_KEY = "sidebar_project_department_filter";

const readStoredDepartment = () => {
  try {
    return localStorage.getItem(DEPARTMENT_FILTER_STORAGE_KEY) ?? ALL_DEPARTMENTS;
  } catch {
    return ALL_DEPARTMENTS;
  }
};

export const SidebarProjectsList = observer(function SidebarProjectsList() {
  // states
  const [isAllProjectsListOpen, setIsAllProjectsListOpen] = useState(true);
  const [isProjectModalOpen, setIsProjectModalOpen] = useState(false);
  const [collapsedDepartments, setCollapsedDepartments] = useState<Set<string>>(new Set());
  // Department picked from the pulldown; narrows the sidebar list only
  const [selectedDepartment, setSelectedDepartment] = useState<string>(readStoredDepartment);
  const [isScrolled, setIsScrolled] = useState(false); // scroll animation state
  // refs
  const containerRef = useRef<HTMLDivElement | null>(null);
  // store hooks
  const { t } = useTranslation();
  const { toggleCreateProjectModal } = useCommandPalette();
  const { allowPermissions } = useUserPermissions();
  const { preferences: projectPreferences } = useProjectNavigationPreferences();
  const { isExtendedProjectSidebarOpened, toggleExtendedProjectSidebar } = useAppTheme();
  const { getDepartmentById, fetchDepartments } = useDepartment();

  const { loader, getPartialProjectById, joinedProjectIds: joinedProjects, updateProjectView } = useProject();
  // router params
  const { workspaceSlug } = useParams();
  const pathname = usePathname();

  // auth
  const isAuthorizedUser = allowPermissions(
    [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
    EUserPermissionsLevel.WORKSPACE
  );

  // Compute limited projects for main sidebar
  const displayedProjects = projectPreferences.showLimitedProjects
    ? joinedProjects.slice(0, projectPreferences.limitedProjectsCount)
    : joinedProjects;

  // Check if there are more projects to show
  const hasMoreProjects =
    projectPreferences.showLimitedProjects && joinedProjects.length > projectPreferences.limitedProjectsCount;

  // Group displayed projects by department, preserving their existing order
  const departmentGroups = useMemo(() => {
    const groups = new Map<string, string[]>();
    displayedProjects.forEach((projectId) => {
      const department = getPartialProjectById(projectId)?.department?.trim() ?? "";
      const existing = groups.get(department);
      if (existing) existing.push(projectId);
      else groups.set(department, [projectId]);
    });
    return Array.from(groups.entries()).map(([department, projectIds]) => ({ department, projectIds }));
  }, [displayedProjects, getPartialProjectById]);

  const projectIndexById = useMemo(() => {
    const map = new Map<string, number>();
    displayedProjects.forEach((projectId, index) => map.set(projectId, index));
    return map;
  }, [displayedProjects]);

  // Only worth grouping when projects actually span more than one department
  const shouldGroupByDepartment = departmentGroups.length > 1;
  // A stored department that no longer has projects falls back to all
  const activeDepartment =
    shouldGroupByDepartment && departmentGroups.some((group) => group.department === selectedDepartment)
      ? selectedDepartment
      : ALL_DEPARTMENTS;
  const visibleDepartmentGroups =
    activeDepartment === ALL_DEPARTMENTS
      ? departmentGroups
      : departmentGroups.filter((group) => group.department === activeDepartment);

  const departmentName = (department: string) =>
    department ? (getDepartmentById(department)?.name ?? department) : t("no_department");

  const changeDepartment = (department: string) => {
    setSelectedDepartment(department);
    try {
      localStorage.setItem(DEPARTMENT_FILTER_STORAGE_KEY, department);
    } catch {
      // Storage unavailable: the choice just isn't remembered
    }
  };

  useEffect(() => {
    if (workspaceSlug) fetchDepartments(workspaceSlug.toString());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceSlug]);

  const toggleDepartment = (department: string) => {
    setCollapsedDepartments((prev) => {
      const next = new Set(prev);
      if (next.has(department)) next.delete(department);
      else next.add(department);
      return next;
    });
  };

  const handleCopyText = async (projectId: string) => {
    await copyUrlToClipboard(`${workspaceSlug}/projects/${projectId}/issues`);
    setToast({
      type: TOAST_TYPE.SUCCESS,
      title: t("link_copied"),
      message: t("project_link_copied_to_clipboard"),
    });
  };

  const handleOnProjectDrop = (
    sourceId: string | undefined,
    destinationId: string | undefined,
    shouldDropAtEnd: boolean
  ) => {
    if (!sourceId || !destinationId || !workspaceSlug) return;
    if (sourceId === destinationId) return;

    const joinedProjectsList: TProject[] = [];
    joinedProjects.map((projectId) => {
      const projectDetails = getPartialProjectById(projectId);
      if (projectDetails) joinedProjectsList.push(projectDetails);
    });

    const sourceIndex = joinedProjects.indexOf(sourceId);
    const destinationIndex = shouldDropAtEnd ? joinedProjects.length : joinedProjects.indexOf(destinationId);

    if (joinedProjectsList.length <= 0) return;

    const updatedSortOrder = orderJoinedProjects(sourceIndex, destinationIndex, sourceId, joinedProjectsList);
    if (updatedSortOrder != undefined)
      updateProjectView(workspaceSlug.toString(), sourceId, { sort_order: updatedSortOrder }).catch(() => {
        setToast({
          type: TOAST_TYPE.ERROR,
          title: t("error"),
          message: t("something_went_wrong"),
        });
      });
  };

  /**
   * Implementing scroll animation styles based on the scroll length of the container
   */
  useEffect(() => {
    const handleScroll = () => {
      if (containerRef.current) {
        const scrollTop = containerRef.current.scrollTop;
        setIsScrolled(scrollTop > 0);
      }
    };
    const currentContainerRef = containerRef.current;
    if (currentContainerRef) {
      currentContainerRef.addEventListener("scroll", handleScroll);
    }
    return () => {
      if (currentContainerRef) {
        currentContainerRef.removeEventListener("scroll", handleScroll);
      }
    };
  }, [containerRef]);

  useEffect(() => {
    const element = containerRef.current;

    if (!element) return;

    return combine(
      autoScrollForElements({
        element,
        canScroll: ({ source }) => source?.data?.dragInstanceId === "PROJECTS",
        getAllowedAxis: () => "vertical",
      })
    );
  }, [containerRef]);

  const toggleListDisclosure = (isOpen: boolean) => {
    setIsAllProjectsListOpen(isOpen);
    localStorage.setItem("isAllProjectsListOpen", isOpen.toString());
  };
  useEffect(() => {
    if (pathname.includes("projects")) {
      setIsAllProjectsListOpen(true);
      localStorage.setItem("isAllProjectsListOpen", "true");
    }
  }, [pathname]);
  return (
    <>
      {workspaceSlug && (
        <CreateProjectModal
          isOpen={isProjectModalOpen}
          onClose={() => setIsProjectModalOpen(false)}
          setToFavorite={false}
          workspaceSlug={workspaceSlug.toString()}
        />
      )}
      <div
        ref={containerRef}
        className={cn({
          "border-t border-strong": isScrolled,
        })}
      >
        <>
          <Disclosure as="div" className="flex flex-col" defaultOpen={isAllProjectsListOpen}>
            <div className="group flex w-full items-center justify-between rounded-sm px-2 py-1.5 text-placeholder hover:bg-layer-transparent-hover">
              <Disclosure.Button
                as="button"
                type="button"
                className="flex w-full items-center gap-1 text-left text-13 font-semibold whitespace-nowrap text-placeholder"
                onClick={() => toggleListDisclosure(!isAllProjectsListOpen)}
                aria-label={t(
                  isAllProjectsListOpen
                    ? "aria_labels.projects_sidebar.close_projects_menu"
                    : "aria_labels.projects_sidebar.open_projects_menu"
                )}
              >
                <span className="text-13 font-semibold">{t("projects")}</span>
              </Disclosure.Button>
              <div className="flex items-center gap-1">
                {isAuthorizedUser && (
                  <Tooltip tooltipHeading={t("create_project")} tooltipContent="">
                    <IconButton
                      variant="ghost"
                      size="sm"
                      icon={PlusIcon}
                      onClick={() => {
                        setIsProjectModalOpen(true);
                      }}
                      data-ph-element={PROJECT_TRACKER_ELEMENTS.SIDEBAR_CREATE_PROJECT_TOOLTIP}
                      className="hidden text-placeholder group-hover:inline-flex"
                      aria-label={t("aria_labels.projects_sidebar.create_new_project")}
                    />
                  </Tooltip>
                )}
                <IconButton
                  variant="ghost"
                  size="sm"
                  icon={ChevronRightIcon}
                  onClick={() => toggleListDisclosure(!isAllProjectsListOpen)}
                  className="text-placeholder"
                  iconClassName={cn("transition-transform", {
                    "rotate-90": isAllProjectsListOpen,
                  })}
                  aria-label={t(
                    isAllProjectsListOpen
                      ? "aria_labels.projects_sidebar.close_projects_menu"
                      : "aria_labels.projects_sidebar.open_projects_menu"
                  )}
                />
              </div>
            </div>
            <Transition
              show={isAllProjectsListOpen}
              enter="transition duration-100 ease-out"
              enterFrom="transform scale-95 opacity-0"
              enterTo="transform scale-100 opacity-100"
              leave="transition duration-75 ease-out"
              leaveFrom="transform scale-100 opacity-100"
              leaveTo="transform scale-95 opacity-0"
            >
              {loader === "init-loader" && (
                <Loader className="w-full space-y-1.5">
                  {Array.from({ length: 4 }).map((_, index) => (
                    // oxlint-disable-next-line react/no-array-index-key
                    <Loader.Item key={index} height="28px" />
                  ))}
                </Loader>
              )}
              {isAllProjectsListOpen && (
                <Disclosure.Panel as="div" className="flex flex-col gap-0.5" static>
                  <>
                    {shouldGroupByDepartment && (
                      <div className="px-1 pb-1">
                        <CustomSelect
                          value={activeDepartment}
                          onChange={changeDepartment}
                          label={
                            <span className="truncate text-12 text-secondary">
                              {activeDepartment === ALL_DEPARTMENTS
                                ? t("project_departments.all_departments")
                                : departmentName(activeDepartment)}
                            </span>
                          }
                          className="w-full"
                          buttonClassName="w-full justify-between"
                          maxHeight="lg"
                          input
                        >
                          <CustomSelect.Option value={ALL_DEPARTMENTS}>
                            {t("project_departments.all_departments")}
                          </CustomSelect.Option>
                          {departmentGroups.map(({ department, projectIds }) => (
                            <CustomSelect.Option key={department || "__no_department__"} value={department}>
                              <span className="flex w-full items-center gap-1.5">
                                {department && getDepartmentById(department)?.color && (
                                  <span
                                    className="size-1.5 flex-shrink-0 rounded-full"
                                    style={{ backgroundColor: getDepartmentById(department)?.color ?? undefined }}
                                  />
                                )}
                                <span className="truncate">{departmentName(department)}</span>
                                <span className="ml-auto text-11 text-placeholder">{projectIds.length}</span>
                              </span>
                            </CustomSelect.Option>
                          ))}
                        </CustomSelect>
                      </div>
                    )}
                    {shouldGroupByDepartment
                      ? visibleDepartmentGroups.map(({ department, projectIds }) => {
                          const isCollapsed = collapsedDepartments.has(department);
                          const departmentColor = department ? getDepartmentById(department)?.color : undefined;
                          const departmentRgb = departmentColor ? hexToRgb(departmentColor) : undefined;
                          return (
                            <div
                              key={department || "__no_department__"}
                              className="flex flex-col gap-0.5 rounded-md py-0.5"
                              style={
                                departmentRgb
                                  ? {
                                      backgroundColor: `rgba(${departmentRgb.r}, ${departmentRgb.g}, ${departmentRgb.b}, 0.07)`,
                                    }
                                  : undefined
                              }
                            >
                              <div className="flex w-full items-center rounded-sm text-tertiary hover:bg-layer-transparent-hover">
                                <button
                                  type="button"
                                  onClick={() => toggleDepartment(department)}
                                  className="flex-shrink-0 py-1 pr-1 pl-2"
                                  aria-label={departmentName(department)}
                                  aria-expanded={!isCollapsed}
                                >
                                  <ChevronRightIcon
                                    className={cn("h-3.5 w-3.5 transition-transform", {
                                      "rotate-90": !isCollapsed,
                                    })}
                                  />
                                </button>
                                {/* The name opens this department's project list in the main area */}
                                <Link
                                  href={`/${workspaceSlug}/projects/?department=${department || "none"}`}
                                  title={t("project_departments.open_department")}
                                  className="flex min-w-0 flex-1 items-center gap-1.5 py-1.5 pr-2 text-secondary hover:text-primary"
                                >
                                  {departmentColor && (
                                    <span
                                      className="size-2.5 flex-shrink-0 rounded-full"
                                      style={{ backgroundColor: departmentColor }}
                                    />
                                  )}
                                  <span className="truncate text-14 font-semibold">{departmentName(department)}</span>
                                  <span className="ml-auto text-12 text-placeholder">{projectIds.length}</span>
                                </Link>
                              </div>
                              {!isCollapsed && (
                                <div className="flex flex-col gap-0.5 pl-2">
                                  {projectIds.map((projectId) => (
                                    <SidebarProjectsListItem
                                      key={projectId}
                                      projectId={projectId}
                                      handleCopyText={() => handleCopyText(projectId)}
                                      projectListType={"JOINED"}
                                      disableDrag={false}
                                      disableDrop={false}
                                      isLastChild={projectIndexById.get(projectId) === displayedProjects.length - 1}
                                      handleOnProjectDrop={handleOnProjectDrop}
                                    />
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })
                      : displayedProjects.map((projectId, index) => (
                          <SidebarProjectsListItem
                            key={projectId}
                            projectId={projectId}
                            handleCopyText={() => handleCopyText(projectId)}
                            projectListType={"JOINED"}
                            disableDrag={false}
                            disableDrop={false}
                            isLastChild={index === displayedProjects.length - 1}
                            handleOnProjectDrop={handleOnProjectDrop}
                          />
                        ))}
                    {hasMoreProjects && (
                      <SidebarNavItem>
                        <button
                          type="button"
                          onClick={() => toggleExtendedProjectSidebar()}
                          className="flex flex-grow items-center gap-1.5 text-13 font-medium text-tertiary"
                          id="extended-project-sidebar-toggle"
                          aria-label={t(
                            isExtendedProjectSidebarOpened
                              ? "aria_labels.app_sidebar.close_extended_sidebar"
                              : "aria_labels.app_sidebar.open_extended_sidebar"
                          )}
                        >
                          <Ellipsis className="size-4 flex-shrink-0" />
                          <span>{isExtendedProjectSidebarOpened ? "Hide" : "More"}</span>
                        </button>
                      </SidebarNavItem>
                    )}
                  </>
                </Disclosure.Panel>
              )}
            </Transition>
          </Disclosure>
        </>

        {isAuthorizedUser && joinedProjects?.length === 0 && (
          <button
            type="button"
            data-ph-element={PROJECT_TRACKER_ELEMENTS.SIDEBAR_CREATE_PROJECT_BUTTON}
            className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-13 leading-5 font-medium text-secondary hover:bg-surface-2"
            onClick={() => {
              toggleCreateProjectModal(true);
            }}
          >
            {t("add_project")}
          </button>
        )}
      </div>
    </>
  );
});
