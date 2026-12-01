/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// plane imports
import { PriorityIcon } from "@plane/blocks/icons";
import { useTranslation } from "@plane/i18n";
// components
import { FilterSubmenu } from "@/components/common/filters/filter-submenu";
// store
import { PROJECT_PRIORITIES } from "@/store/project/project-status";

type Props = {
  appliedFilters: string[] | null;
  handleUpdate: (val: string) => void;
};

export const FilterPriority = observer(function FilterPriority(props: Props) {
  const { appliedFilters, handleUpdate } = props;
  const { t } = useTranslation();
  const options = PROJECT_PRIORITIES.map((priority) => ({
    value: priority,
    label: t(priority),
    icon: <PriorityIcon priority={priority} className="h-3 w-3" />,
  }));

  return (
    <FilterSubmenu
      label={t("project_fields.priority")}
      options={options}
      appliedFilters={appliedFilters}
      onToggle={handleUpdate}
    />
  );
});
