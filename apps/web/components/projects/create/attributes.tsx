/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef } from "react";
import { useParams } from "next/navigation";
import { Controller, useFormContext } from "react-hook-form";
import { InputField } from "@makeplane/propel/components/input-field";
// plane imports
import { Select } from "@plane/blocks/select";
import type { TNetworkChoice } from "@plane/constants";
import { NETWORK_CHOICES, ETabIndices } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
import type { IProject } from "@plane/types";
import { getTabIndex } from "@plane/utils";
// components
import { MemberSelect } from "@/components/dropdowns/member/member-select";
import { PrioritySelect } from "@/components/dropdowns/priority/priority-select";
import { DepartmentSelect } from "@/components/project/department-select";
import { ProjectNetworkIcon } from "@/components/project/project-network-icon";
// services
import { DepartmentService } from "@/services/project/department.service";

type Props = {
  isMobile?: boolean;
  setIdentifierPreview?: (identifier: string | null) => void;
};

const departmentService = new DepartmentService();

function ProjectAttributes(props: Props) {
  const { isMobile = false, setIdentifierPreview } = props;
  const { workspaceSlug } = useParams();
  const { t } = useTranslation();
  const {
    control,
    setValue,
    formState: { errors },
  } = useFormContext<IProject>();
  const { getIndex } = getTabIndex(ETabIndices.PROJECT_CREATE, isMobile);
  // Ignores responses for a department the user has already switched away from
  const latestDepartmentId = useRef<string | null>(null);

  const handleDepartmentChange = async (departmentId: string | null, prefix?: string) => {
    setValue("department", departmentId);
    latestDepartmentId.current = departmentId;
    setIdentifierPreview?.(null);
    if (!departmentId || !prefix || !workspaceSlug) return;

    // Only a preview for the placeholder: a blank identifier is assigned by the server on create
    try {
      const identifier = await departmentService.getNextProjectIdentifier(workspaceSlug.toString(), departmentId);
      if (latestDepartmentId.current === departmentId) setIdentifierPreview?.(identifier);
    } catch (error) {
      console.error("Failed to fetch the next project identifier", error);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-x-2 gap-y-3 md:grid-cols-4">
        <div className="md:col-span-3">
          <Controller
            name="requester"
            control={control}
            rules={{ maxLength: { value: 255, message: t("title_should_be_less_than_255_characters") } }}
            render={({ field: { value, onChange } }) => (
              <InputField
                size="lg"
                orientation="vertical"
                error={errors?.requester?.message}
                id="requester"
                name="requester"
                type="text"
                value={value ?? ""}
                onChange={(e) => onChange(e.target.value)}
                placeholder={t("project_fields.requester_placeholder")}
                aria-label={t("project_fields.requester")}
              />
            )}
          />
        </div>
        <div>
          <Controller
            name="priority_order"
            control={control}
            rules={{
              validate: (value) =>
                value === null || value === undefined || (Number.isInteger(value) && value >= 1)
                  ? true
                  : t("project_fields.priority_order_invalid"),
            }}
            render={({ field: { value, onChange } }) => (
              <InputField
                size="lg"
                orientation="vertical"
                error={errors?.priority_order?.message}
                id="priority_order"
                name="priority_order"
                type="number"
                min={1}
                step={1}
                value={value ?? ""}
                onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
                placeholder={t("project_fields.priority_order")}
                aria-label={t("project_fields.priority_order")}
              />
            )}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Controller
          name="department"
          control={control}
          render={({ field: { value } }) => (
            <DepartmentSelect
              value={value ?? null}
              onChange={(departmentId, prefix) => void handleDepartmentChange(departmentId, prefix)}
              variant="pill-md"
              tabIndex={getIndex("department")}
            />
          )}
        />
        <Controller
          name="network"
          control={control}
          render={({ field: { onChange, value } }) => {
            const currentNetwork = NETWORK_CHOICES.find((n) => n.key === value);

            return (
              <Select<TNetworkChoice>
                getValues={() => NETWORK_CHOICES}
                value={currentNetwork ?? null}
                onChange={(key) => onChange(Number(key))}
                getOptionValue={(network) => String(network.key)}
                getOptionLabel={(network) => t(network.i18n_label)}
                getOptionIcon={(network) => (
                  <ProjectNetworkIcon iconKey={network.iconKey} className="mt-0.5 size-4 shrink-0" />
                )}
                getOptionDescription={(network) => t(network.description)}
                placeholder={t("select_network")}
                showSearch={false}
                pinSelected={false}
                estimateItemSize={64}
              >
                <Select.Trigger<TNetworkChoice>
                  variant="pill-md"
                  tabIndex={getIndex("network")}
                  prependIcon={(networks) =>
                    networks[0] ? <ProjectNetworkIcon iconKey={networks[0].iconKey} /> : undefined
                  }
                >
                  {(networks) => (
                    <span className="truncate">{networks[0] ? t(networks[0].i18n_label) : t("select_network")}</span>
                  )}
                </Select.Trigger>
              </Select>
            );
          }}
        />
        <Controller
          name="project_lead"
          control={control}
          render={({ field: { value, onChange } }) => {
            if (value === undefined || value === null || typeof value === "string")
              return (
                <MemberSelect
                  value={value ?? null}
                  // Re-picking the current lead (or clearing it) unsets it, as the legacy picker did.
                  onChange={(lead) => onChange(!lead || lead === value ? null : lead)}
                  placeholder={t("lead")}
                  multiple={false}
                  variant="pill-md"
                  tabIndex={getIndex("lead")}
                />
              );
            else return <></>;
          }}
        />
        <Controller
          name="assignee_ids"
          control={control}
          render={({ field: { value, onChange } }) => (
            <MemberSelect
              value={value ?? []}
              onChange={onChange}
              placeholder={t("project_fields.assignees")}
              multiple
              multipleLabel={(count) => `${t("project_fields.assignees")} ${count}`}
              variant="pill-md"
            />
          )}
        />
        <Controller
          name="priority"
          control={control}
          render={({ field: { value, onChange } }) => (
            <PrioritySelect
              value={value ?? "none"}
              onChange={onChange}
              placeholder={t("project_fields.priority")}
              variant="pill-md"
            />
          )}
        />
      </div>
    </div>
  );
}

export default ProjectAttributes;

export { ProjectAttributes };
