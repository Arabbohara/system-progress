/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import { observer } from "mobx-react";
import { Button } from "@makeplane/propel/components/button";
import {
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogHeading,
  DialogMain,
  DialogTitle,
} from "@makeplane/propel/components/dialog";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { EditOutline } from "@makeplane/propel/icons";
// plane imports
import { Select } from "@plane/blocks/select";
import { setToast } from "@plane/blocks/toast";
import { useTranslation } from "@plane/i18n";
import type { TDepartmentAccess } from "@plane/types";
import { EUserProjectRoles } from "@plane/types";
// hooks
import { useDepartment } from "@/hooks/store/use-department";

/** Department id -> role; departments without access are left out */
export type TDepartmentAccessMap = Partial<Record<string, EUserProjectRoles>>;

const NO_ACCESS = 0;
const ACCESS_LEVELS = [NO_ACCESS, EUserProjectRoles.GUEST, EUserProjectRoles.MEMBER, EUserProjectRoles.ADMIN] as const;
type TAccessLevel = (typeof ACCESS_LEVELS)[number];

const I18N = "workspace_settings.settings.departments";
const ACCESS_LABEL_KEYS: Record<TAccessLevel, string> = {
  [NO_ACCESS]: `${I18N}.access_none`,
  [EUserProjectRoles.GUEST]: `${I18N}.access_view`,
  [EUserProjectRoles.MEMBER]: `${I18N}.access_edit`,
  [EUserProjectRoles.ADMIN]: `${I18N}.access_admin`,
};
const ACCESS_HINT_KEYS: Partial<Record<TAccessLevel, string>> = {
  [EUserProjectRoles.GUEST]: `${I18N}.access_view_hint`,
  [EUserProjectRoles.MEMBER]: `${I18N}.access_edit_hint`,
  [EUserProjectRoles.ADMIN]: `${I18N}.access_admin_hint`,
};

export const toDepartmentAccessList = (access: TDepartmentAccessMap): TDepartmentAccess[] =>
  Object.entries(access).flatMap(([department_id, role]) => (role ? [{ department_id, role }] : []));

const useAccessLabel = () => {
  const { t } = useTranslation();
  return (role: number) => t(ACCESS_LABEL_KEYS[role as TAccessLevel] ?? ACCESS_LABEL_KEYS[NO_ACCESS]);
};

type TDepartmentAccessPickerProps = {
  workspaceSlug: string;
  value: TDepartmentAccessMap;
  onChange: (value: TDepartmentAccessMap) => void;
};

/** One row per department with a "No access / View / Edit / Admin" select */
export const DepartmentAccessPicker = observer(function DepartmentAccessPicker(props: TDepartmentAccessPickerProps) {
  const { workspaceSlug, value, onChange } = props;
  const { t } = useTranslation();
  const accessLabel = useAccessLabel();
  const { workspaceDepartments, fetchDepartments } = useDepartment();

  useEffect(() => {
    if (!workspaceDepartments) void fetchDepartments(workspaceSlug);
  }, [workspaceDepartments, fetchDepartments, workspaceSlug]);

  const handleChange = (departmentId: string, role: TAccessLevel) => {
    const next = { ...value };
    if (role === NO_ACCESS) delete next[departmentId];
    else next[departmentId] = role;
    onChange(next);
  };

  if (!workspaceDepartments || workspaceDepartments.length === 0)
    return <p className="text-body-xs-regular text-tertiary">{t(`${I18N}.empty_state`)}</p>;

  return (
    <div className="divide-y divide-subtle rounded-md border border-subtle">
      {workspaceDepartments.map((department) => {
        const role: TAccessLevel = value[department.id] ?? NO_ACCESS;
        return (
          <div key={department.id} className="flex items-center justify-between gap-3 px-3 py-1.5">
            <span className="flex min-w-0 items-center gap-2">
              {department.color && (
                <span className="size-2 flex-shrink-0 rounded-full" style={{ backgroundColor: department.color }} />
              )}
              <span className="truncate text-body-sm-regular text-primary">{department.name}</span>
            </span>
            <Select<TAccessLevel>
              getValues={() => [...ACCESS_LEVELS]}
              value={role}
              onChange={(nextRole) => handleChange(department.id, Number(nextRole) as TAccessLevel)}
              getOptionValue={(level) => String(level)}
              getOptionLabel={(level) => accessLabel(level)}
              getOptionDescription={(level) => (ACCESS_HINT_KEYS[level] ? t(ACCESS_HINT_KEYS[level]) : undefined)}
              showSearch={false}
              pinSelected={false}
            >
              <Select.Trigger<TAccessLevel> variant="select-md" className="w-32 shrink-0">
                {(levels) => {
                  const selected = levels[0] ?? role;
                  return (
                    <span className={selected === NO_ACCESS ? "truncate text-placeholder" : "truncate text-primary"}>
                      {accessLabel(selected)}
                    </span>
                  );
                }}
              </Select.Trigger>
            </Select>
          </div>
        );
      })}
    </div>
  );
});

type TMemberDepartmentAccessModalProps = {
  isOpen: boolean;
  onClose: () => void;
  workspaceSlug: string;
  memberId: string;
  memberName: string;
};

const MemberDepartmentAccessModal = observer(function MemberDepartmentAccessModal(
  props: TMemberDepartmentAccessModalProps
) {
  const { isOpen, onClose, workspaceSlug, memberId, memberName } = props;
  const { t } = useTranslation();
  const { getMemberDepartments, setMemberDepartmentAccess } = useDepartment();
  const [access, setAccess] = useState<TDepartmentAccessMap>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Start from the member's current departments every time the modal opens
  useEffect(() => {
    if (!isOpen) return;
    const current: TDepartmentAccessMap = {};
    getMemberDepartments(memberId).forEach((departmentMember) => {
      current[departmentMember.department_id] = departmentMember.role;
    });
    setAccess(current);
  }, [isOpen, memberId, getMemberDepartments]);

  const handleSave = async () => {
    setIsSubmitting(true);
    try {
      await setMemberDepartmentAccess(workspaceSlug, memberId, toDepartmentAccessList(access));
      setToast({ type: "success", title: t("success"), message: t(`${I18N}.member_access_saved_toast`) });
      onClose();
    } catch (error) {
      const message = (error as { error?: string } | undefined)?.error;
      setToast({ type: "error", title: t("toast.error"), message: message ?? t("something_went_wrong") });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent size="lg">
        <DialogMain>
          <DialogHeader>
            <DialogHeading>
              <DialogTitle>
                {t(`${I18N}.member_access_title`)} · {memberName}
              </DialogTitle>
              <DialogDescription>{t(`${I18N}.member_access_description`)}</DialogDescription>
            </DialogHeading>
          </DialogHeader>
          <DialogBody>
            <div className="max-h-[60vh] overflow-y-auto">
              <DepartmentAccessPicker workspaceSlug={workspaceSlug} value={access} onChange={setAccess} />
            </div>
          </DialogBody>
        </DialogMain>
        <DialogActions>
          <Button variant="secondary" size="md" stretch="auto" label={t("cancel")} onClick={onClose} />
          <Button
            variant="primary"
            size="md"
            stretch="auto"
            label={t("save")}
            onClick={() => void handleSave()}
            loading={isSubmitting}
          />
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
});

type TMemberDepartmentsColumnProps = {
  workspaceSlug: string;
  memberId: string;
  memberName: string;
  canEdit: boolean;
};

/** Members table cell: the member's departments with their access, and an edit button for admins */
export const MemberDepartmentsColumn = observer(function MemberDepartmentsColumn(props: TMemberDepartmentsColumnProps) {
  const { workspaceSlug, memberId, memberName, canEdit } = props;
  const { t } = useTranslation();
  const accessLabel = useAccessLabel();
  const { getMemberDepartments, getDepartmentById } = useDepartment();
  const [isModalOpen, setIsModalOpen] = useState(false);

  const departments = getMemberDepartments(memberId)
    .map((departmentMember) => ({
      id: departmentMember.department_id,
      name: getDepartmentById(departmentMember.department_id)?.name,
      role: departmentMember.role,
    }))
    .filter((department) => department.name);

  return (
    <div className="group flex w-56 items-center gap-1">
      <div className="flex min-w-0 flex-1 flex-wrap gap-1">
        {departments.length === 0 ? (
          <span className="text-placeholder">—</span>
        ) : (
          departments.map((department) => (
            <span
              key={department.id}
              className="truncate rounded-sm bg-layer-1 px-1.5 py-0.5 text-caption-sm-regular text-secondary"
            >
              {department.name}・{accessLabel(department.role)}
            </span>
          ))
        )}
      </div>
      {canEdit && (
        <>
          <IconButton
            variant="ghost"
            size="xs"
            icon={<Icon icon={EditOutline} />}
            onClick={() => setIsModalOpen(true)}
            aria-label={t(`${I18N}.member_access_title`)}
          />
          <MemberDepartmentAccessModal
            isOpen={isModalOpen}
            onClose={() => setIsModalOpen(false)}
            workspaceSlug={workspaceSlug}
            memberId={memberId}
            memberName={memberName}
          />
        </>
      )}
    </div>
  );
});
