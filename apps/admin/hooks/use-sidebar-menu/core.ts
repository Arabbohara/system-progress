/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// plane imports
import {
  AiStarFourOutline,
  ImageOutline,
  LockOutline,
  MailOutline,
  MembersOutline,
  SettingsOutline,
  WorkspaceOutline,
} from "@makeplane/propel/icons";
// types
import type { TSidebarMenuItem } from "./types";

export type TCoreSidebarMenuKey =
  | "general"
  | "email"
  | "workspace"
  | "authentication"
  | "ai"
  | "image"
  | "team-activity";

// name/description hold translation keys, resolved by useSidebarMenu().
export const coreSidebarMenuLinks: Record<TCoreSidebarMenuKey, TSidebarMenuItem> = {
  general: {
    Icon: SettingsOutline,
    name: "admin.sidebar.general.name",
    description: "admin.sidebar.general.description",
    href: `/general/`,
  },
  "team-activity": {
    Icon: MembersOutline,
    name: "admin.sidebar.team_activity.name",
    description: "admin.sidebar.team_activity.description",
    href: `/team-activity/`,
  },
  email: {
    Icon: MailOutline,
    name: "admin.sidebar.email.name",
    description: "admin.sidebar.email.description",
    href: `/email/`,
  },
  workspace: {
    Icon: WorkspaceOutline,
    name: "admin.sidebar.workspaces.name",
    description: "admin.sidebar.workspaces.description",
    href: `/workspace/`,
  },
  authentication: {
    Icon: LockOutline,
    name: "admin.sidebar.authentication.name",
    description: "admin.sidebar.authentication.description",
    href: `/authentication/`,
  },
  ai: {
    Icon: AiStarFourOutline,
    name: "admin.sidebar.ai.name",
    description: "admin.sidebar.ai.description",
    href: `/ai/`,
  },
  image: {
    Icon: ImageOutline,
    name: "admin.sidebar.image.name",
    description: "admin.sidebar.image.description",
    href: `/image/`,
  },
};
