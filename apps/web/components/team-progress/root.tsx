/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import { observer } from "mobx-react";
import { useSearchParams } from "next/navigation";
import useSWR from "swr";
import { Button } from "@makeplane/propel/components/button";
import { Icon } from "@makeplane/propel/components/icon";
import {
  DotOutline,
  MembersOutline,
  PlusCircleOutline,
  ProjectsOutline,
  SearchOutline,
  SendOutline,
  SettingsOutline,
  TickCircleOutline,
  WarningTriangleOutline,
} from "@makeplane/propel/icons";
// plane imports
import { useTranslation } from "@plane/i18n";
import { Select } from "@plane/blocks/select";
import { Loader } from "@plane/blocks/skeleton";
import { setToast } from "@plane/blocks/toast";
import type { TTeamProgressMember } from "@plane/types";
import { cn } from "@plane/utils";
// hooks
import { useDepartment } from "@/hooks/store/use-department";
// services
import { TeamProgressService } from "@/services/workspace/team-progress.service";
// local imports
import type { TPeriod } from "./period-filter";
import { TeamProgressPeriodFilter, presetPeriod } from "./period-filter";
import { TeamEvaluationTable } from "./evaluation";
import { SlackReportModal } from "./slack-report-modal";
import { TeamMemberTile, TeamProjectTile, memberName, openCount } from "./tiles";

const teamProgressService = new TeamProgressService();

type TView = "members" | "projects" | "evaluation";
const ALL_DEPARTMENTS = "__all__";

function SummaryCard({ icon, label, value, tone }: { icon: ReactNode; label: string; value: number; tone: string }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-subtle bg-surface-1 p-3">
      <span className={cn("grid size-9 flex-shrink-0 place-items-center rounded-md", tone)}>{icon}</span>
      <span className="min-w-0">
        <span className="block text-20 leading-6 font-semibold text-primary">{value}</span>
        <span className="block truncate text-11 text-tertiary">{label}</span>
      </span>
    </div>
  );
}

export const TeamProgressRoot = observer(function TeamProgressRoot(props: { workspaceSlug: string }) {
  const { workspaceSlug } = props;
  const { t } = useTranslation();
  const searchParams = useSearchParams();
  const [period, setPeriod] = useState<TPeriod>(() => {
    const start = searchParams.get("start_date");
    const end = searchParams.get("end_date");
    return start && end ? { start_date: start, end_date: end } : presetPeriod(7);
  });
  const [view, setView] = useState<TView>("members");
  const [departmentId, setDepartmentId] = useState<string>(ALL_DEPARTMENTS);
  const [query, setQuery] = useState("");
  const [isSlackModalOpen, setIsSlackModalOpen] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const { workspaceDepartments, getDepartmentById, fetchDepartments } = useDepartment();

  useSWR(`WORKSPACE_DEPARTMENTS_${workspaceSlug}`, () => fetchDepartments(workspaceSlug), {
    revalidateOnFocus: false,
  });
  const { data, isLoading, error } = useSWR(
    `TEAM_PROGRESS_${workspaceSlug}_${period.start_date}_${period.end_date}`,
    () => teamProgressService.getTeamProgress(workspaceSlug, period),
    { revalidateOnFocus: false, keepPreviousData: true }
  );

  // Only fetched once the evaluation view is opened
  const {
    data: evaluation,
    isLoading: isEvaluationLoading,
    error: evaluationError,
  } = useSWR(
    view === "evaluation" ? `TEAM_EVALUATION_${workspaceSlug}_${period.start_date}_${period.end_date}` : null,
    () => teamProgressService.getTeamEvaluation(workspaceSlug, period),
    { revalidateOnFocus: false, keepPreviousData: true }
  );

  const normalizedQuery = query.trim().toLowerCase();
  const members = useMemo(
    () =>
      (data?.members ?? [])
        .filter((member) => departmentId === ALL_DEPARTMENTS || member.department_ids.includes(departmentId))
        .filter((member) => !normalizedQuery || memberName(member).toLowerCase().includes(normalizedQuery))
        .slice()
        .sort(
          (a, b) =>
            Number(b.projects.length > 0) - Number(a.projects.length > 0) ||
            b.totals.started - a.totals.started ||
            openCount(b.totals) - openCount(a.totals) ||
            memberName(a).localeCompare(memberName(b), "ja")
        ),
    [data, departmentId, normalizedQuery]
  );

  const evaluationMembers = useMemo(
    () =>
      (evaluation?.members ?? [])
        .filter((member) => departmentId === ALL_DEPARTMENTS || member.department_ids.includes(departmentId))
        .filter((member) => !normalizedQuery || memberName(member).toLowerCase().includes(normalizedQuery)),
    [evaluation, departmentId, normalizedQuery]
  );

  const projects = useMemo(
    () =>
      (data?.projects ?? [])
        .filter((project) => departmentId === ALL_DEPARTMENTS || project.department_id === departmentId)
        .filter((project) => !normalizedQuery || project.name.toLowerCase().includes(normalizedQuery)),
    [data, departmentId, normalizedQuery]
  );

  const assigneesByProject = useMemo(() => {
    const map = new Map<string, TTeamProgressMember[]>();
    (data?.members ?? []).forEach((member) =>
      member.projects.forEach((project) => {
        const list = map.get(project.id);
        if (list) list.push(member);
        else map.set(project.id, [member]);
      })
    );
    return map;
  }, [data]);

  const handleSendToSlack = async () => {
    setIsSending(true);
    try {
      await teamProgressService.sendSlackReport(workspaceSlug, period);
      setToast({ type: "success", title: t("success"), message: t("team_progress.slack.sent_toast") });
    } catch (sendError) {
      setToast({
        type: "error",
        title: t("error"),
        message: (sendError as { error?: string } | undefined)?.error ?? t("something_went_wrong_please_try_again"),
      });
    } finally {
      setIsSending(false);
    }
  };

  const departmentLabel =
    departmentId === ALL_DEPARTMENTS
      ? t("team_progress.filters.all_departments")
      : (getDepartmentById(departmentId)?.name ?? "");

  return (
    <div className="flex flex-col gap-5 px-page-x py-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <TeamProgressPeriodFilter period={period} onChange={setPeriod} />
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="md"
            stretch="auto"
            label={t("team_progress.print")}
            onClick={() => window.print()}
          />
          <Button
            variant="secondary"
            size="md"
            stretch="auto"
            icon={<Icon icon={SettingsOutline} />}
            label={t("team_progress.slack.settings")}
            onClick={() => setIsSlackModalOpen(true)}
          />
          <Button
            variant="primary"
            size="md"
            stretch="auto"
            icon={<Icon icon={SendOutline} />}
            label={t("team_progress.slack.send_now")}
            onClick={() => void handleSendToSlack()}
            loading={isSending}
          />
        </div>
      </div>

      {/* Summary */}
      {data && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          <SummaryCard
            icon={<MembersOutline className="size-4" />}
            label={t("team_progress.summary.members")}
            value={data.summary.members}
            tone="bg-layer-1 text-secondary"
          />
          <SummaryCard
            icon={<ProjectsOutline className="size-4" />}
            label={t("team_progress.summary.active_projects")}
            value={data.summary.active_projects}
            tone="bg-layer-1 text-secondary"
          />
          <SummaryCard
            icon={<DotOutline className="size-4" />}
            label={t("team_progress.summary.started")}
            value={data.summary.started}
            tone="bg-accent-subtle text-accent-primary"
          />
          <SummaryCard
            icon={<TickCircleOutline className="size-4" />}
            label={t("team_progress.summary.completed")}
            value={data.summary.completed}
            tone="bg-success-subtle text-success-primary"
          />
          <SummaryCard
            icon={<PlusCircleOutline className="size-4" />}
            label={t("team_progress.summary.created")}
            value={data.summary.created}
            tone="bg-layer-1 text-secondary"
          />
          <SummaryCard
            icon={<WarningTriangleOutline className="size-4" />}
            label={t("team_progress.summary.overdue")}
            value={data.summary.overdue}
            tone="bg-danger-subtle text-danger-primary"
          />
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <div className="flex items-center rounded-md border border-subtle p-0.5">
          {(["members", "projects", "evaluation"] as TView[]).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setView(option)}
              className={cn("rounded-sm px-3 py-1 text-12 font-medium text-secondary hover:bg-layer-1", {
                "bg-layer-1 text-primary": view === option,
              })}
            >
              {t(`team_progress.view.${option}`)}
            </button>
          ))}
        </div>
        {(workspaceDepartments?.length ?? 0) > 0 && (
          <Select<string>
            getValues={() => [ALL_DEPARTMENTS, ...(workspaceDepartments ?? []).map((department) => department.id)]}
            value={departmentId}
            onChange={(id) => setDepartmentId(id)}
            getOptionValue={(id) => id}
            getOptionLabel={(id) =>
              id === ALL_DEPARTMENTS ? t("team_progress.filters.all_departments") : (getDepartmentById(id)?.name ?? "")
            }
            showSearch={(workspaceDepartments?.length ?? 0) > 8}
            pinSelected={false}
          >
            <Select.Trigger<string> variant="select-md">
              {() => <span className="truncate">{departmentLabel}</span>}
            </Select.Trigger>
          </Select>
        )}
        <div className="flex items-center gap-1.5 rounded-md border border-subtle px-2 py-1">
          <SearchOutline className="size-3.5 text-tertiary" />
          <input
            className="w-40 bg-transparent text-12 text-primary outline-none placeholder:text-placeholder"
            placeholder={t("team_progress.filters.search")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      </div>

      {/* Tiles */}
      {view === "evaluation" ? (
        evaluationError ? (
          <p className="text-13 text-danger-primary">
            {(evaluationError as { error?: string } | undefined)?.error ?? t("something_went_wrong_please_try_again")}
          </p>
        ) : isEvaluationLoading && !evaluation ? (
          <Loader className="flex flex-col gap-2">
            {Array.from({ length: 6 }, (_, index) => (
              <Loader.Item key={index} height="48px" />
            ))}
          </Loader>
        ) : (
          <TeamEvaluationTable workspaceSlug={workspaceSlug} members={evaluationMembers} />
        )
      ) : error ? (
        <p className="text-13 text-danger-primary">
          {(error as { error?: string } | undefined)?.error ?? t("something_went_wrong_please_try_again")}
        </p>
      ) : isLoading && !data ? (
        <Loader className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, index) => (
            <Loader.Item key={index} height="220px" />
          ))}
        </Loader>
      ) : view === "members" ? (
        members.length === 0 ? (
          <p className="text-13 text-tertiary">{t("team_progress.empty")}</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {members.map((member) => (
              <TeamMemberTile key={member.member_id} member={member} workspaceSlug={workspaceSlug} />
            ))}
          </div>
        )
      ) : projects.length === 0 ? (
        <p className="text-13 text-tertiary">{t("team_progress.empty")}</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((project) => (
            <TeamProjectTile
              key={project.id}
              project={project}
              assignees={assigneesByProject.get(project.id) ?? []}
              workspaceSlug={workspaceSlug}
            />
          ))}
        </div>
      )}

      <SlackReportModal
        isOpen={isSlackModalOpen}
        onClose={() => setIsSlackModalOpen(false)}
        workspaceSlug={workspaceSlug}
      />
    </div>
  );
});
