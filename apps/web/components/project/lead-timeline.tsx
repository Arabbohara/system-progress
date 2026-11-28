/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useMemo } from "react";
import { observer } from "mobx-react";
import Link from "next/link";
import { useParams } from "next/navigation";
// plane imports
import { useTranslation } from "@plane/i18n";
import { Avatar } from "@makeplane/propel/components/avatar";
import { Logo } from "@plane/blocks/emoji-icon-picker";
import type { TProject } from "@plane/types";
import { getFileURL } from "@plane/utils";
// hooks
import { useMember } from "@/hooks/store/use-member";
import { useProject } from "@/hooks/store/use-project";
import { getProjectPeopleIds } from "@/store/project/project-status";

const DAY_MS = 24 * 60 * 60 * 1000;

/** "YYYY-MM-DD" -> UTC midnight in ms */
const parseDay = (value: string | null | undefined): number | undefined => {
  if (!value) return undefined;
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return undefined;
  return Date.UTC(year, month - 1, day);
};

const formatDay = (ms: number) => {
  const date = new Date(ms);
  return `${date.getUTCFullYear()}/${date.getUTCMonth() + 1}/${date.getUTCDate()}`;
};

/** A project's bar; a project with only one of the dates is drawn as a single day */
const getProjectSpan = (project: TProject) => {
  const start = parseDay(project.timeline_start);
  const end = parseDay(project.timeline_end);
  if (start === undefined && end === undefined) return undefined;
  const from = start ?? end!;
  const to = end ?? start!;
  return { start: Math.min(from, to), end: Math.max(from, to) };
};

type TLeadGroup = { leadId: string; projects: TProject[] };

export const ProjectLeadTimeline = observer(function ProjectLeadTimeline() {
  const { workspaceSlug } = useParams();
  const { t } = useTranslation();
  const { filteredProjectIds, getProjectById } = useProject();
  const { getUserDetails } = useMember();

  const groups = useMemo(() => {
    const byLead = new Map<string, TProject[]>();
    (filteredProjectIds ?? []).forEach((projectId) => {
      const project = getProjectById(projectId);
      if (!project) return;
      // A project shows up under its lead and under each of its assignees
      const people = getProjectPeopleIds(project);
      (people.length > 0 ? people : [""]).forEach((leadId) => {
        const existing = byLead.get(leadId);
        if (existing) existing.push(project);
        else byLead.set(leadId, [project]);
      });
    });
    const result: TLeadGroup[] = Array.from(byLead.entries()).map(([leadId, projects]) => ({
      leadId,
      // Dated projects first, in start order
      // oxlint-disable-next-line unicorn/no-array-sort
      projects: projects.slice().sort((a, b) => {
        const spanA = getProjectSpan(a);
        const spanB = getProjectSpan(b);
        if (!spanA || !spanB) return spanA ? -1 : spanB ? 1 : 0;
        return spanA.start - spanB.start;
      }),
    }));
    const leadName = (leadId: string) => getUserDetails(leadId)?.display_name ?? "";
    // oxlint-disable-next-line unicorn/no-array-sort
    return result.sort((a, b) => {
      // "No lead" goes last
      if (!a.leadId || !b.leadId) return a.leadId ? -1 : b.leadId ? 1 : 0;
      return leadName(a.leadId).localeCompare(leadName(b.leadId), "ja");
    });
  }, [filteredProjectIds, getProjectById, getUserDetails]);

  // Visible range: whole months around every dated project and today
  const range = useMemo(() => {
    const now = new Date();
    const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    let min = today;
    let max = today;
    groups.forEach((group) =>
      group.projects.forEach((project) => {
        const span = getProjectSpan(project);
        if (!span) return;
        min = Math.min(min, span.start);
        max = Math.max(max, span.end);
      })
    );
    const first = new Date(min);
    const last = new Date(max);
    const start = Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 1);
    const end = Date.UTC(last.getUTCFullYear(), last.getUTCMonth() + 1, 1);
    const months: { start: number; label: string }[] = [];
    for (let cursor = new Date(start); cursor.getTime() < end; cursor.setUTCMonth(cursor.getUTCMonth() + 1)) {
      const month = cursor.getUTCMonth();
      months.push({
        start: cursor.getTime(),
        label: months.length === 0 || month === 0 ? `${cursor.getUTCFullYear()}/${month + 1}` : `${month + 1}`,
      });
    }
    return { start, end, total: end - start, today, months };
  }, [groups]);

  const toPercent = (ms: number) => ((ms - range.start) / range.total) * 100;

  return (
    <div>
      <p className="px-4 py-2 text-12 text-tertiary">{t("project_departments.timeline_hint")}</p>
      {/* Month header */}
      <div className="flex border-y border-subtle bg-surface-1 text-11 text-tertiary">
        <div className="w-72 flex-shrink-0 px-4 py-1.5">{t("project_departments.lead")}</div>
        <div className="relative flex-1">
          {range.months.map((month) => (
            <span
              key={month.start}
              className="absolute top-0 bottom-0 flex items-center border-l border-subtle pl-1"
              style={{ left: `${toPercent(month.start)}%` }}
            >
              {month.label}
            </span>
          ))}
        </div>
        <div className="w-12 flex-shrink-0" />
      </div>
      <div className="divide-y divide-subtle">
        {groups.map((group) => {
          const lead = group.leadId ? getUserDetails(group.leadId) : undefined;
          return (
            <div key={group.leadId || "__no_lead__"} className="py-1.5">
              <div className="flex items-center gap-2 px-4 py-1">
                {lead ? (
                  <Link
                    href={`/${workspaceSlug}/profile/${lead.id}`}
                    className="flex min-w-0 items-center gap-2 text-13 font-medium text-primary hover:underline"
                  >
                    <Avatar
                      alt={lead.display_name}
                      fallback={lead.display_name?.[0]?.toUpperCase()}
                      src={getFileURL(lead.avatar_url)}
                      size="md"
                    />
                    <span className="truncate">{lead.display_name}</span>
                  </Link>
                ) : (
                  <span className="text-13 font-medium text-tertiary">{t("project_departments.no_lead")}</span>
                )}
                <span className="rounded-full bg-surface-2 px-2 py-0.5 text-11 text-secondary">
                  {t("project_departments.total_projects", { count: group.projects.length })}
                </span>
              </div>
              {group.projects.map((project) => {
                const span = getProjectSpan(project);
                const progress = project.progress ?? 0;
                return (
                  <div key={project.id} className="flex items-center hover:bg-surface-1">
                    <Link
                      href={`/${workspaceSlug}/projects/${project.id}/issues`}
                      className="flex w-72 flex-shrink-0 items-center gap-2 py-1 pr-2 pl-10 text-12 text-secondary hover:text-primary"
                    >
                      <Logo logo={project.logo_props} size={12} />
                      <span className="font-mono w-14 flex-shrink-0 truncate font-medium text-tertiary">
                        {project.identifier}
                      </span>
                      <span className="truncate">{project.name}</span>
                    </Link>
                    <div className="relative h-6 flex-1">
                      {range.months.map((month) => (
                        <span
                          key={month.start}
                          className="absolute top-0 bottom-0 border-l border-subtle"
                          style={{ left: `${toPercent(month.start)}%` }}
                        />
                      ))}
                      <span
                        className="absolute top-0 bottom-0 border-l border-danger-strong"
                        style={{ left: `${toPercent(range.today)}%` }}
                        title={t("project_departments.today")}
                      />
                      {span ? (
                        <span
                          className="absolute top-1 bottom-1 overflow-hidden rounded-sm bg-accent-subtle"
                          style={{
                            left: `${toPercent(span.start)}%`,
                            width: `max(4px, ${((span.end + DAY_MS - span.start) / range.total) * 100}%)`,
                          }}
                          title={`${project.name}: ${formatDay(span.start)} – ${formatDay(span.end)} (${progress}%)`}
                        >
                          <span className="block h-full bg-accent-primary" style={{ width: `${progress}%` }} />
                        </span>
                      ) : (
                        <span className="absolute inset-y-0 left-2 flex items-center text-11 text-placeholder">
                          {t("project_departments.no_dates")}
                        </span>
                      )}
                    </div>
                    <span className="w-12 flex-shrink-0 pr-4 text-right text-11 text-secondary">{progress}%</span>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
});
