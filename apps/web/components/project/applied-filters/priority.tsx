/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// plane imports
import { PriorityIcon } from "@plane/blocks/icons";
import { useTranslation } from "@plane/i18n";
import type { TProjectPriority } from "@plane/types";
// components
import { RemovableChip } from "@/components/common/removable-chip";

type Props = {
  handleRemove: (val: string) => void;
  values: string[];
  editable: boolean | undefined;
};

export const AppliedProjectPriorityFilters = observer(function AppliedProjectPriorityFilters(props: Props) {
  const { handleRemove, values, editable } = props;
  const { t } = useTranslation();

  return (
    <>
      {values.map((priority) => (
        <RemovableChip
          key={priority}
          variant="soft"
          icon={<PriorityIcon priority={priority as TProjectPriority} className="h-3 w-3" />}
          label={t(priority)}
          ariaLabel={t(priority)}
          onRemove={editable ? () => handleRemove(priority) : undefined}
        />
      ))}
    </>
  );
});
