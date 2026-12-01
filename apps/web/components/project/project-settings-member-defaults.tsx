/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { observer } from "mobx-react";
import { Controller, useForm } from "react-hook-form";
import useSWR from "swr";
// plane imports
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
import { setToast } from "@plane/blocks/toast";
import type { IProject, IUserLite, IWorkspace, TProjectStatus } from "@plane/types";
import { Select } from "@plane/blocks/select";
import { InputField } from "@makeplane/propel/components/input-field";
import { Switch } from "@makeplane/propel/components/switch";
import { Loader } from "@plane/blocks/skeleton";
// constants
import { PROJECT_DETAILS } from "@plane/constants";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useUserPermissions } from "@/hooks/store/user";
// components
import { MemberSelect } from "@/components/dropdowns/member/member-select";
import { PrioritySelect } from "@/components/dropdowns/priority/priority-select";

const PROJECT_STATUSES: TProjectStatus[] = ["in_progress", "on_hold", "completed"];

const defaultValues: Partial<IProject> = {
  project_lead: null,
  default_assignee: null,
};

type TDefaultSettingItemProps = {
  title: string;
  description: string;
  children: ReactNode;
};

function DefaultSettingItem({ title, description, children }: TDefaultSettingItemProps) {
  return (
    <div className="flex items-center justify-between gap-x-2 px-4 py-3">
      <div className="flex flex-col gap-0.5">
        <h4 className="text-body-sm-medium">{title}</h4>
        <p className="text-body-2xs-regular text-tertiary">{description}</p>
      </div>
      <div className="w-full max-w-48 sm:max-w-72">{children}</div>
    </div>
  );
}

type TSaveOnBlurInputProps = {
  id: string;
  label: string;
  placeholder?: string;
  value: string;
  type?: "text" | "number";
  maxLength?: number;
  disabled?: boolean;
  /** Returns an error message to show instead of saving, or null when the draft is valid */
  validate?: (draft: string) => string | null;
  onSave: (draft: string) => Promise<void>;
};

/** A text field that saves when it loses focus or on Enter, and only when the value changed */
function SaveOnBlurInput(props: TSaveOnBlurInputProps) {
  const { id, label, placeholder, value, type = "text", maxLength, disabled, validate, onSave } = props;
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(value);
    setError(null);
  }, [value]);

  const save = async () => {
    const next = draft.trim();
    if (next === value) return;
    const validationError = validate?.(next) ?? null;
    setError(validationError);
    if (validationError) return;
    try {
      await onSave(next);
    } catch {
      setDraft(value);
    }
  };

  return (
    <InputField
      size="md"
      orientation="vertical"
      id={id}
      name={id}
      type={type}
      min={type === "number" ? 1 : undefined}
      step={type === "number" ? 1 : undefined}
      maxLength={maxLength}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => void save()}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      placeholder={placeholder}
      aria-label={label}
      error={error ?? undefined}
      disabled={disabled}
    />
  );
}

type TProjectSettingsMemberDefaultsProps = {
  workspaceSlug: string;
  projectId: string;
};

export const ProjectSettingsMemberDefaults = observer(function ProjectSettingsMemberDefaults(
  props: TProjectSettingsMemberDefaultsProps
) {
  const { workspaceSlug, projectId } = props;
  // plane hooks
  const { t } = useTranslation();
  // store hooks
  const { allowPermissions } = useUserPermissions();

  const { currentProjectDetails, fetchProjectDetails, updateProject } = useProject();
  // derived values
  const isAdmin = allowPermissions(
    [EUserPermissions.ADMIN],
    EUserPermissionsLevel.PROJECT,
    workspaceSlug,
    currentProjectDetails?.id
  );
  // form info
  const { reset, control } = useForm<IProject>({ defaultValues });
  // fetching user members
  useSWR(
    workspaceSlug && projectId ? PROJECT_DETAILS(workspaceSlug, projectId) : null,
    workspaceSlug && projectId ? () => fetchProjectDetails(workspaceSlug, projectId) : null
  );

  useEffect(() => {
    if (!currentProjectDetails) return;

    reset({
      ...currentProjectDetails,
      default_assignee:
        (currentProjectDetails.default_assignee as IUserLite)?.id ?? currentProjectDetails.default_assignee,
      project_lead: (currentProjectDetails.project_lead as IUserLite)?.id ?? currentProjectDetails.project_lead,
      workspace: (currentProjectDetails.workspace as IWorkspace).id,
    });
  }, [currentProjectDetails, reset]);

  const submitChanges = async (formData: Partial<IProject>) => {
    if (!workspaceSlug || !projectId) return;

    reset({
      ...currentProjectDetails,
      default_assignee:
        (currentProjectDetails?.default_assignee as IUserLite)?.id ?? currentProjectDetails?.default_assignee,
      project_lead: (currentProjectDetails?.project_lead as IUserLite)?.id ?? currentProjectDetails?.project_lead,
      ...formData,
    });

    await updateProject(workspaceSlug, projectId, {
      default_assignee:
        formData.default_assignee === "none"
          ? null
          : (formData.default_assignee ?? currentProjectDetails?.default_assignee),
      project_lead:
        formData.project_lead === "none" ? null : (formData.project_lead ?? currentProjectDetails?.project_lead),
    })
      .then(() => {
        setToast({
          title: `${t("success")}!`,
          type: "success",
          message: t("project_settings.general.toast.success"),
        });
        return undefined;
      })
      .catch((err) => {
        console.error(err);
      });
  };

  const updateField = async (data: Partial<IProject>, { rethrow = false } = {}) => {
    if (!workspaceSlug || !projectId) return;
    try {
      await updateProject(workspaceSlug, projectId, data);
      setToast({ title: `${t("success")}!`, type: "success", message: t("project_fields.updated_toast") });
    } catch (error) {
      console.error(error);
      setToast({ title: t("toast.error"), type: "error", message: t("something_went_wrong") });
      if (rethrow) throw error;
    }
  };

  const toggleGuestViewAllIssues = async (value: boolean) => {
    if (!workspaceSlug || !projectId) return;

    updateProject(workspaceSlug, projectId, {
      guest_view_all_features: value,
    })
      .then(() => {
        setToast({
          title: `${t("success")}!`,
          type: "success",
          message: t("project_settings.general.toast.success"),
        });
        return undefined;
      })
      .catch((err) => {
        console.error(err);
      });
  };

  return (
    <div className="mt-6 mb-10 flex flex-col divide-y divide-subtle overflow-hidden rounded-lg border border-subtle bg-layer-2">
      <DefaultSettingItem title="Project Lead" description="Select the project lead for the project.">
        {currentProjectDetails ? (
          <Controller
            control={control}
            name="project_lead"
            render={({ field: { value } }) => (
              <MemberSelect
                value={value as string | null}
                // The clear row emits "", which `submitChanges` stores as null through its "none" branch.
                onChange={(val: string) => {
                  void submitChanges({ project_lead: val || "none" });
                }}
                variant="select-md"
                projectId={projectId}
                disabled={!isAdmin}
                placeholder={t("common.none")}
                clearable
                clearLabel={t("common.none")}
              />
            )}
          />
        ) : (
          <Loader className="h-9 w-full">
            <Loader.Item width="100%" height="100%" />
          </Loader>
        )}
      </DefaultSettingItem>
      {currentProjectDetails && (
        <>
          <DefaultSettingItem
            title={t("project_fields.assignees")}
            description={t("project_fields.assignees_description")}
          >
            {/* Any workspace member: assigning someone also gives them access to the project */}
            <MemberSelect
              value={currentProjectDetails.assignee_ids ?? []}
              onChange={(assigneeIds) => void updateField({ assignee_ids: assigneeIds })}
              placeholder={t("project_fields.assignees")}
              multiple
              multipleLabel={(count) => `${t("project_fields.assignees")} ${count}`}
              variant="select-md"
              disabled={!isAdmin}
            />
          </DefaultSettingItem>
          <DefaultSettingItem
            title={t("project_fields.requester")}
            description={t("project_fields.requester_description")}
          >
            <SaveOnBlurInput
              id="project-requester"
              label={t("project_fields.requester")}
              placeholder={t("project_fields.requester_placeholder")}
              value={currentProjectDetails.requester ?? ""}
              maxLength={255}
              disabled={!isAdmin}
              onSave={(requester) => updateField({ requester }, { rethrow: true })}
            />
          </DefaultSettingItem>
          <DefaultSettingItem
            title={t("project_fields.priority")}
            description={t("project_fields.priority_description")}
          >
            <PrioritySelect
              value={currentProjectDetails.priority ?? "none"}
              onChange={(priority) => void updateField({ priority })}
              variant="select-md"
              disabled={!isAdmin}
            />
          </DefaultSettingItem>
          <DefaultSettingItem
            title={t("project_fields.priority_order")}
            description={t("project_fields.priority_order_description")}
          >
            <SaveOnBlurInput
              id="project-priority-order"
              type="number"
              label={t("project_fields.priority_order")}
              placeholder={t("project_fields.priority_order")}
              value={currentProjectDetails.priority_order?.toString() ?? ""}
              disabled={!isAdmin}
              validate={(draft) =>
                draft === "" || /^[1-9]\d*$/.test(draft) ? null : t("project_fields.priority_order_invalid")
              }
              onSave={(draft) =>
                updateField({ priority_order: draft === "" ? null : Number(draft) }, { rethrow: true })
              }
            />
          </DefaultSettingItem>
          <DefaultSettingItem title={t("project_status.label")} description={t("project_fields.status_description")}>
            <Select<TProjectStatus>
              getValues={() => PROJECT_STATUSES}
              value={currentProjectDetails.status ?? "in_progress"}
              onChange={(status) => void updateField({ status: status as TProjectStatus })}
              getOptionValue={(status) => status}
              getOptionLabel={(status) => t(`project_status.${status}`)}
              showSearch={false}
              pinSelected={false}
              disabled={!isAdmin}
            >
              <Select.Trigger<TProjectStatus> variant="select-md" disabled={!isAdmin}>
                {(statuses) => (
                  <span className="min-w-0 grow truncate text-left">
                    {t(`project_status.${statuses[0] ?? currentProjectDetails.status ?? "in_progress"}`)}
                  </span>
                )}
              </Select.Trigger>
            </Select>
          </DefaultSettingItem>
        </>
      )}
      <DefaultSettingItem title="Default Assignee" description="Select the default assignee for the project.">
        {currentProjectDetails ? (
          <Controller
            control={control}
            name="default_assignee"
            render={({ field: { value } }) => (
              <MemberSelect
                value={value as string | null}
                // The clear row emits "", which `submitChanges` stores as null through its "none" branch.
                onChange={(val: string) => {
                  void submitChanges({ default_assignee: val || "none" });
                }}
                variant="select-md"
                projectId={projectId}
                disabled={!isAdmin}
                placeholder={t("common.none")}
                clearable
                clearLabel={t("common.none")}
              />
            )}
          />
        ) : (
          <Loader className="h-9 w-full">
            <Loader.Item width="100%" height="100%" />
          </Loader>
        )}
      </DefaultSettingItem>
      {currentProjectDetails && (
        <DefaultSettingItem
          title="Guest access"
          description="This will allow guests to have view access to all the project work items."
        >
          <div className="flex items-center justify-end">
            <Switch
              size="sm"
              checked={!!currentProjectDetails?.guest_view_all_features}
              onCheckedChange={toggleGuestViewAllIssues}
              disabled={!isAdmin}
              aria-label="Guest access"
            />
          </div>
        </DefaultSettingItem>
      )}
    </div>
  );
});
