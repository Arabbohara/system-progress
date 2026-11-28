/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
import { Button } from "@makeplane/propel/components/button";
import { Input } from "@makeplane/propel/components/input";
import { AddOutline } from "@makeplane/propel/icons";
// plane imports
import { Select } from "@plane/blocks/select";
import type { SelectVariant } from "@plane/blocks/select";
import { setToast } from "@plane/blocks/toast";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
import type { TDepartment } from "@plane/types";
import { generateRandomColor, hslToHex } from "@plane/utils";
// hooks
import { useDepartment } from "@/hooks/store/use-department";
import { useUserPermissions } from "@/hooks/store/user";

type Props = {
  value: string | null | undefined;
  onChange: (departmentId: string | null, prefix?: string) => void;
  variant: SelectVariant;
  disabled?: boolean;
  className?: string;
  tabIndex?: number;
  id?: string;
};

export const DepartmentSelect = observer(function DepartmentSelect(props: Props) {
  const { value, onChange, variant, disabled, className, tabIndex, id } = props;
  const { workspaceSlug } = useParams();
  const { t } = useTranslation();
  const { workspaceDepartments, fetchDepartments, createDepartment } = useDepartment();
  const { allowPermissions } = useUserPermissions();
  // Guests cannot create departments (the API rejects it too)
  const canCreateDepartment = allowPermissions(
    [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
    EUserPermissionsLevel.WORKSPACE
  );

  const [isCreating, setIsCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPrefix, setNewPrefix] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (workspaceSlug) void fetchDepartments(workspaceSlug.toString());
  }, [workspaceSlug, fetchDepartments]);

  const departments = workspaceDepartments ?? [];
  const selected = departments.find((department) => department.id === value) ?? null;

  const handleCreate = async () => {
    if (!workspaceSlug || !newName.trim() || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const department = await createDepartment(workspaceSlug.toString(), {
        name: newName.trim(),
        prefix: newPrefix.trim().toUpperCase(),
        color: hslToHex(generateRandomColor(newName.trim())),
      });
      onChange(department.id, department.prefix);
      setIsCreating(false);
      setNewName("");
      setNewPrefix("");
    } catch (error) {
      const fieldErrors = error as { name?: string[]; prefix?: string[] } | undefined;
      setToast({
        type: "error",
        title: t("toast.error"),
        message: fieldErrors?.name?.[0] ?? fieldErrors?.prefix?.[0] ?? t("something_went_wrong"),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const footer = canCreateDepartment ? (
    <div className="border-t border-subtle p-2">
      {isCreating ? (
        <div className="flex flex-col gap-1.5">
          <Input
            size="md"
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            placeholder={t("project_department_placeholder")}
            aria-label={t("project_department_placeholder")}
          />
          <Input
            size="md"
            value={newPrefix}
            onChange={(event) => setNewPrefix(event.target.value.toUpperCase().slice(0, 8))}
            placeholder="VGL"
            aria-label={t("common.project_id")}
          />
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="primary"
              stretch="auto"
              label={t("add")}
              onClick={() => void handleCreate()}
              loading={isSubmitting}
              disabled={!newName.trim()}
            />
            <Button size="sm" variant="ghost" stretch="auto" label={t("cancel")} onClick={() => setIsCreating(false)} />
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="flex w-full items-center gap-1 rounded-sm px-1 py-1.5 text-13 text-secondary hover:bg-layer-transparent-hover"
          onClick={() => setIsCreating(true)}
        >
          <AddOutline className="size-3.5" />
          {t("add")} {t("common.project_department")}
        </button>
      )}
    </div>
  ) : undefined;

  return (
    <Select<TDepartment>
      getValues={() => departments}
      value={selected}
      onChange={(departmentId) => {
        const department = departments.find((item) => item.id === departmentId);
        onChange(departmentId || null, department?.prefix);
      }}
      getOptionValue={(department) => department.id}
      getOptionLabel={(department) => department.name}
      getOptionIcon={(department) =>
        department.color ? (
          <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: department.color }} />
        ) : undefined
      }
      placeholder={t("common.project_department")}
      footer={footer}
      pinSelected={false}
      disabled={disabled}
      onClose={() => setIsCreating(false)}
    >
      <Select.Trigger<TDepartment>
        id={id}
        variant={variant}
        className={className}
        tabIndex={tabIndex}
        disabled={disabled}
      >
        {(picked) => (
          <span
            className={
              picked[0] ? "min-w-0 grow truncate text-left" : "min-w-0 grow truncate text-left text-placeholder"
            }
          >
            {picked[0]?.name ?? t("common.project_department")}
          </span>
        )}
      </Select.Trigger>
    </Select>
  );
});
