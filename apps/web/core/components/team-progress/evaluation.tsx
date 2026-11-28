/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight } from "lucide-react";
// plane imports
import { useTranslation } from "@plane/i18n";
import type { TTeamEvaluationMember, TTeamEvaluationProject } from "@plane/types";
import { Avatar, CustomSelect } from "@plane/ui";
import { cn, getFileURL } from "@plane/utils";
// local imports
import { memberName } from "./tiles";

const I18N = "team_progress.evaluation";

type TSortKey = "completed" | "on_time_rate" | "high_priority" | "overdue" | "name";
const SORT_KEYS: TSortKey[] = ["completed", "on_time_rate", "high_priority", "overdue", "name"];

const PRIORITY_TONE: Record<string, string> = {
  urgent: "bg-danger-subtle text-danger-primary",
  high: "bg-warning-subtle text-warning-primary",
  medium: "bg-accent-subtle text-accent-primary",
  low: "bg-layer-1 text-secondary",
};

const STATUS_TONE: Record<TTeamEvaluationProject["status"], string> = {
  completed: "border-success-subtle text-success-primary",
  in_progress: "border-subtle text-secondary",
  on_hold: "border-subtle text-tertiary",
};

/** Share of completed items with a due date that were done by it; null when none had a due date */
const onTimeRate = (member: TTeamEvaluationMember) => {
  const withDueDate = member.completed_on_time + member.completed_late;
  return withDueDate === 0 ? null : Math.round((member.completed_on_time / withDueDate) * 100);
};

const isInactive = (member: TTeamEvaluationMember) =>
  member.completed === 0 && member.open === 0 && member.created === 0 && member.projects.length === 0;

const formatDate = (value: string) => {
  const date = new Date(value);
  return `${date.getMonth() + 1}/${date.getDate()}`;
};

type Props = {
  workspaceSlug: string;
  members: TTeamEvaluationMember[];
};

export function TeamEvaluationTable(props: Props) {
  const { workspaceSlug, members } = props;
  const { t } = useTranslation();
  const [sortKey, setSortKey] = useState<TSortKey>("completed");
  const [hideInactive, setHideInactive] = useState(true);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const rows = useMemo(() => {
    const visible = hideInactive ? members.filter((member) => !isInactive(member)) : members;
    const byName = (a: TTeamEvaluationMember, b: TTeamEvaluationMember) =>
      memberName(a).localeCompare(memberName(b), "ja");
    const compare: Record<TSortKey, (a: TTeamEvaluationMember, b: TTeamEvaluationMember) => number> = {
      completed: (a, b) => b.completed - a.completed || b.completed_high_priority - a.completed_high_priority,
      on_time_rate: (a, b) => (onTimeRate(b) ?? -1) - (onTimeRate(a) ?? -1) || b.completed - a.completed,
      high_priority: (a, b) => b.completed_high_priority - a.completed_high_priority || b.completed - a.completed,
      overdue: (a, b) => b.overdue - a.overdue || b.open - a.open,
      name: byName,
    };
    // oxlint-disable-next-line unicorn/no-array-sort
    return visible.slice().sort((a, b) => compare[sortKey](a, b) || byName(a, b));
  }, [members, sortKey, hideInactive]);

  const maxCompleted = Math.max(1, ...rows.map((member) => member.completed));

  const toggle = (memberId: string) =>
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(memberId)) next.delete(memberId);
      else next.add(memberId);
      return next;
    });

  const sortLabel = (key: TSortKey) =>
    key === "name"
      ? t(`${I18N}.member`)
      : key === "on_time_rate"
        ? t(`${I18N}.on_time_rate`)
        : key === "high_priority"
          ? t(`${I18N}.high_priority`)
          : t(`${I18N}.${key}`);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-12 text-tertiary">{t(`${I18N}.description`)}</p>
        <div className="flex items-center gap-3 print:hidden">
          <label className="flex cursor-pointer items-center gap-1.5 text-12 text-secondary">
            <input type="checkbox" checked={hideInactive} onChange={(event) => setHideInactive(event.target.checked)} />
            {t(`${I18N}.hide_inactive`)}
          </label>
          <CustomSelect
            value={sortKey}
            onChange={setSortKey}
            label={
              <span className="text-12">
                {t(`${I18N}.sort_by`)}: {sortLabel(sortKey)}
              </span>
            }
            input
          >
            {SORT_KEYS.map((key) => (
              <CustomSelect.Option key={key} value={key}>
                {sortLabel(key)}
              </CustomSelect.Option>
            ))}
          </CustomSelect>
        </div>
      </div>

      <div className="overflow-x-auto rounded-md border border-subtle">
        <table className="w-full min-w-[960px] text-12">
          <thead className="bg-surface-1 text-11 text-tertiary">
            <tr className="border-b border-subtle text-left">
              <th className="px-3 py-2 font-medium">{t(`${I18N}.member`)}</th>
              <th className="w-44 px-3 py-2 font-medium">{t(`${I18N}.completed`)}</th>
              <th className="w-24 px-3 py-2 text-right font-medium">{t(`${I18N}.on_time_rate`)}</th>
              <th className="w-20 px-3 py-2 text-right font-medium">{t(`${I18N}.high_priority`)}</th>
              <th className="w-16 px-3 py-2 text-right font-medium">{t(`${I18N}.created`)}</th>
              <th className="w-16 px-3 py-2 text-right font-medium">{t(`${I18N}.open`)}</th>
              <th className="w-20 px-3 py-2 text-right font-medium">{t(`${I18N}.overdue`)}</th>
              <th className="px-3 py-2 font-medium">{t(`${I18N}.projects`)}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((member) => {
              const isOpen = expanded.has(member.member_id);
              const rate = onTimeRate(member);
              const leadCount = member.projects.filter((project) => project.role === "lead").length;
              return (
                <Fragment key={member.member_id}>
                  <tr
                    className="cursor-pointer border-b border-subtle align-top hover:bg-surface-1"
                    onClick={() => toggle(member.member_id)}
                  >
                    <td className="px-3 py-2.5">
                      <span className="flex items-center gap-2">
                        {isOpen ? (
                          <ChevronDown className="size-3.5 flex-shrink-0 text-tertiary print:hidden" />
                        ) : (
                          <ChevronRight className="size-3.5 flex-shrink-0 text-tertiary print:hidden" />
                        )}
                        <Avatar name={member.display_name} src={getFileURL(member.avatar_url ?? "")} size="md" />
                        <Link
                          href={`/${workspaceSlug}/profile/${member.member_id}`}
                          onClick={(event) => event.stopPropagation()}
                          className="truncate text-13 font-medium text-primary hover:underline"
                        >
                          {memberName(member)}
                        </Link>
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="flex items-center gap-2">
                        <span className="w-7 text-right text-14 font-semibold text-primary">{member.completed}</span>
                        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                          <span
                            className="block h-full rounded-full bg-success-primary"
                            style={{ width: `${(member.completed / maxCompleted) * 100}%` }}
                          />
                        </span>
                      </span>
                    </td>
                    <td
                      className="px-3 py-2.5 text-right"
                      title={t(`${I18N}.on_time_detail`, {
                        on_time: member.completed_on_time,
                        late: member.completed_late,
                        no_due: member.completed_no_due_date,
                      })}
                    >
                      {rate === null ? (
                        <span className="text-placeholder">{t(`${I18N}.no_due`)}</span>
                      ) : (
                        <span
                          className={cn(
                            "font-medium",
                            rate >= 80 ? "text-success-primary" : rate < 50 && "text-danger-primary"
                          )}
                        >
                          {rate}%
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right text-secondary">{member.completed_high_priority}</td>
                    <td className="px-3 py-2.5 text-right text-secondary">{member.created}</td>
                    <td className="px-3 py-2.5 text-right text-secondary">{member.open}</td>
                    <td
                      className={cn(
                        "px-3 py-2.5 text-right",
                        member.overdue > 0 ? "font-medium text-danger-primary" : "text-secondary"
                      )}
                    >
                      {member.overdue}
                    </td>
                    <td className="px-3 py-2.5">
                      {member.projects.length === 0 ? (
                        <span className="text-placeholder">—</span>
                      ) : (
                        <span className="flex flex-col gap-1">
                          <span className="text-11 text-tertiary">
                            {t(`${I18N}.projects_summary`, {
                              lead: leadCount,
                              assignee: member.projects.length - leadCount,
                            })}
                            {member.completed_projects > 0 &&
                              ` · ${t(`${I18N}.completed_projects`, { count: member.completed_projects })}`}
                          </span>
                          <span className="flex flex-wrap gap-1">
                            {member.projects.map((project) => (
                              <span
                                key={project.id}
                                className={cn("rounded-sm border px-1.5 py-0.5 text-11", STATUS_TONE[project.status])}
                                title={`${project.name} · ${t(`project_status.${project.status}`)} · ${project.progress}% · ${t(
                                  project.role === "lead" ? `${I18N}.role_lead` : `${I18N}.role_assignee`
                                )}`}
                              >
                                <span className="font-mono">{project.identifier}</span>
                                {project.role === "lead" && <span className="ml-0.5">★</span>}
                                {PRIORITY_TONE[project.priority] && (
                                  <span className={cn("ml-1 rounded-sm px-1", PRIORITY_TONE[project.priority])}>
                                    {t(project.priority)}
                                  </span>
                                )}
                              </span>
                            ))}
                          </span>
                        </span>
                      )}
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="border-b border-subtle bg-surface-1">
                      <td colSpan={8} className="px-3 py-3 pl-12">
                        <p className="mb-2 text-11 font-medium text-tertiary">{t(`${I18N}.completed_items`)}</p>
                        {member.items.length === 0 ? (
                          <p className="text-12 text-placeholder">{t(`${I18N}.no_items`)}</p>
                        ) : (
                          <ul className="flex flex-col gap-1">
                            {member.items.map((item) => (
                              <li key={item.id} className="flex items-center gap-2 text-12">
                                <span className="w-10 flex-shrink-0 text-tertiary">
                                  {formatDate(item.completed_at)}
                                </span>
                                <Link
                                  href={`/${workspaceSlug}/browse/${item.project_identifier}-${item.sequence_id}/`}
                                  className="font-mono w-24 flex-shrink-0 truncate text-tertiary hover:underline"
                                >
                                  {item.project_identifier}-{item.sequence_id}
                                </Link>
                                <span className="min-w-0 flex-1 truncate text-primary">{item.name}</span>
                                {PRIORITY_TONE[item.priority] && (
                                  <span
                                    className={cn("rounded-sm px-1.5 py-0.5 text-11", PRIORITY_TONE[item.priority])}
                                  >
                                    {t(item.priority)}
                                  </span>
                                )}
                                {item.on_time !== null && (
                                  <span
                                    className={cn(
                                      "rounded-sm px-1.5 py-0.5 text-11",
                                      item.on_time
                                        ? "bg-success-subtle text-success-primary"
                                        : "bg-danger-subtle text-danger-primary"
                                    )}
                                  >
                                    {item.on_time ? t(`${I18N}.on_time`) : t(`${I18N}.late`)}
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                        {member.items_truncated && (
                          <p className="mt-2 text-11 text-tertiary">{t(`${I18N}.items_truncated`)}</p>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
