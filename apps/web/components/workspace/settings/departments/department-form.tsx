/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
// plane imports
import { useTranslation } from "@plane/i18n";
import { Button } from "@makeplane/propel/components/button";
import { Input } from "@makeplane/propel/components/input";
import type { TDepartment } from "@plane/types";
import { generateRandomColor, hslToHex } from "@plane/utils";

type Props = {
  department?: TDepartment;
  onSubmit: (data: Pick<TDepartment, "name" | "prefix" | "color">) => Promise<void>;
  onCancel: () => void;
};

/** Inline form used to create a department or edit its name, prefix and color */
export function DepartmentForm(props: Props) {
  const { department, onSubmit, onCancel } = props;
  const { t } = useTranslation();
  const [name, setName] = useState(department?.name ?? "");
  const [prefix, setPrefix] = useState(department?.prefix ?? "");
  const [color, setColor] = useState(department?.color || "");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await onSubmit({
        name: trimmedName,
        prefix: prefix.trim().toUpperCase(),
        color: color || hslToHex(generateRandomColor(trimmedName)),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-wrap items-center gap-2 rounded-md border border-subtle px-4 py-3"
    >
      <input
        type="color"
        value={color || "#8b8d98"}
        onChange={(event) => setColor(event.target.value)}
        aria-label={t("workspace_settings.settings.departments.color")}
        title={t("workspace_settings.settings.departments.color")}
        className="size-7 flex-shrink-0 cursor-pointer rounded-sm border border-subtle bg-transparent p-0.5"
      />
      <div className="min-w-40 flex-1">
        <Input
          size="md"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={t("workspace_settings.settings.departments.name_placeholder")}
          aria-label={t("workspace_settings.settings.departments.name_placeholder")}
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus
        />
      </div>
      <div className="w-36">
        <Input
          size="md"
          value={prefix}
          onChange={(event) => setPrefix(event.target.value.toUpperCase().slice(0, 8))}
          placeholder={t("workspace_settings.settings.departments.prefix_placeholder")}
          aria-label={t("workspace_settings.settings.departments.prefix_placeholder")}
        />
      </div>
      <div className="flex items-center gap-2">
        <Button variant="secondary" size="md" stretch="auto" type="button" label={t("cancel")} onClick={onCancel} />
        <Button
          variant="primary"
          size="md"
          stretch="auto"
          type="submit"
          label={department ? t("save") : t("add")}
          loading={isSubmitting}
          disabled={!name.trim()}
        />
      </div>
    </form>
  );
}
