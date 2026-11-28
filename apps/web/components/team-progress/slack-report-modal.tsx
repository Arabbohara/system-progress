/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import useSWR from "swr";
// plane imports
import { useTranslation } from "@plane/i18n";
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
import { Input } from "@makeplane/propel/components/input";
import { Switch } from "@makeplane/propel/components/switch";
import { Select } from "@plane/blocks/select";
import { setToast } from "@plane/blocks/toast";
import type { TSlackReportFrequency, TSlackReportSettingUpdate } from "@plane/types";
import { renderFormattedDate, renderFormattedTime } from "@plane/utils";
// services
import { TeamProgressService } from "@/services/workspace/team-progress.service";

const teamProgressService = new TeamProgressService();

const FREQUENCIES: TSlackReportFrequency[] = ["daily", "weekly", "monthly"];
const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

type Props = {
  isOpen: boolean;
  onClose: () => void;
  workspaceSlug: string;
};

const hourLabel = (hour: number) => `${String(hour).padStart(2, "0")}:00`;

export function SlackReportModal(props: Props) {
  const { isOpen, onClose, workspaceSlug } = props;
  const { t } = useTranslation();
  const [webhookUrl, setWebhookUrl] = useState("");
  const [form, setForm] = useState<Required<Omit<TSlackReportSettingUpdate, "webhook_url">>>({
    is_enabled: false,
    frequency: "weekly",
    weekday: 0,
    hour: 9,
  });
  const [isSaving, setIsSaving] = useState(false);

  const { data: setting, mutate } = useSWR(
    isOpen ? `SLACK_REPORT_SETTING_${workspaceSlug}` : null,
    isOpen ? () => teamProgressService.getSlackReportSetting(workspaceSlug) : null,
    { revalidateOnFocus: false }
  );

  useEffect(() => {
    if (!setting) return;
    setForm({
      is_enabled: setting.is_enabled,
      frequency: setting.frequency,
      weekday: setting.weekday,
      hour: setting.hour,
    });
    setWebhookUrl("");
  }, [setting]);

  const weekdayLabel = (weekday: number) => t(`team_progress.slack.weekdays.${weekday}`);
  const frequencyLabel = (frequency: TSlackReportFrequency) => t(`team_progress.slack.frequency.${frequency}`);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const data: TSlackReportSettingUpdate = { ...form };
      if (webhookUrl.trim()) data.webhook_url = webhookUrl.trim();
      const updated = await teamProgressService.updateSlackReportSetting(workspaceSlug, data);
      await mutate(updated, false);
      setToast({ type: "success", title: t("success"), message: t("team_progress.slack.saved_toast") });
      onClose();
    } catch (error) {
      setToast({
        type: "error",
        title: t("error"),
        message: (error as { error?: string } | undefined)?.error ?? t("something_went_wrong_please_try_again"),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveWebhook = async () => {
    try {
      const updated = await teamProgressService.updateSlackReportSetting(workspaceSlug, {
        webhook_url: "",
        is_enabled: false,
      });
      await mutate(updated, false);
    } catch (error) {
      setToast({
        type: "error",
        title: t("error"),
        message: (error as { error?: string } | undefined)?.error ?? t("something_went_wrong_please_try_again"),
      });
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
              <DialogTitle>{t("team_progress.slack.title")}</DialogTitle>
              <DialogDescription>{t("team_progress.slack.description")}</DialogDescription>
            </DialogHeading>
          </DialogHeader>
          <DialogBody>
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="slack-webhook-url" className="text-13 font-medium text-primary">
                  {t("team_progress.slack.webhook_url")}
                </label>
                {setting?.webhook_configured && (
                  <div className="flex items-center justify-between gap-2 rounded-md bg-layer-1 px-2 py-1.5">
                    <code className="truncate text-12 text-secondary">{setting.webhook_url_masked}</code>
                    <button
                      type="button"
                      className="flex-shrink-0 text-12 text-danger-primary hover:underline"
                      onClick={() => void handleRemoveWebhook()}
                    >
                      {t("team_progress.slack.remove_webhook")}
                    </button>
                  </div>
                )}
                <Input
                  size="md"
                  id="slack-webhook-url"
                  type="url"
                  value={webhookUrl}
                  onChange={(event) => setWebhookUrl(event.target.value)}
                  placeholder={
                    setting?.webhook_configured
                      ? t("team_progress.slack.webhook_replace_placeholder")
                      : "https://hooks.slack.com/services/..."
                  }
                />
                <p className="text-11 text-tertiary">{t("team_progress.slack.webhook_help")}</p>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-13 text-secondary">{t("team_progress.slack.schedule")}</span>
                  <Select<TSlackReportFrequency>
                    getValues={() => [...FREQUENCIES]}
                    value={form.frequency}
                    onChange={(frequency) =>
                      setForm((current) => ({ ...current, frequency: frequency as TSlackReportFrequency }))
                    }
                    getOptionValue={(frequency) => frequency}
                    getOptionLabel={(frequency) => frequencyLabel(frequency)}
                    showSearch={false}
                    pinSelected={false}
                  >
                    <Select.Trigger<TSlackReportFrequency> variant="select-md">
                      {() => <span>{frequencyLabel(form.frequency)}</span>}
                    </Select.Trigger>
                  </Select>
                  {form.frequency === "weekly" && (
                    <Select<number>
                      getValues={() => [...WEEKDAYS]}
                      value={form.weekday}
                      onChange={(weekday) => setForm((current) => ({ ...current, weekday: Number(weekday) }))}
                      getOptionValue={(weekday) => String(weekday)}
                      getOptionLabel={(weekday) => weekdayLabel(weekday)}
                      showSearch={false}
                      pinSelected={false}
                    >
                      <Select.Trigger<number> variant="select-md">
                        {() => <span>{weekdayLabel(form.weekday)}</span>}
                      </Select.Trigger>
                    </Select>
                  )}
                  {form.frequency === "monthly" && (
                    <span className="text-13 text-secondary">{t("team_progress.slack.monthly_day")}</span>
                  )}
                  <Select<number>
                    getValues={() => [...HOURS]}
                    value={form.hour}
                    onChange={(hour) => setForm((current) => ({ ...current, hour: Number(hour) }))}
                    getOptionValue={(hour) => String(hour)}
                    getOptionLabel={(hour) => hourLabel(hour)}
                    showSearch={false}
                    pinSelected={false}
                  >
                    <Select.Trigger<number> variant="select-md">
                      {() => <span>{hourLabel(form.hour)}</span>}
                    </Select.Trigger>
                  </Select>
                </div>
                <p className="text-11 text-tertiary">{t("team_progress.slack.schedule_help")}</p>
              </div>

              <label className="flex w-fit cursor-pointer items-center gap-2">
                <Switch
                  size="sm"
                  checked={form.is_enabled}
                  onCheckedChange={(checked) => setForm((current) => ({ ...current, is_enabled: checked }))}
                />
                <span className="text-13 text-primary">{t("team_progress.slack.enabled")}</span>
              </label>

              {setting?.last_sent_at && (
                <p className="text-12 text-tertiary">
                  {t("team_progress.slack.last_sent", {
                    date: `${renderFormattedDate(setting.last_sent_at)} ${renderFormattedTime(setting.last_sent_at)}`,
                  })}
                </p>
              )}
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
            loading={isSaving}
          />
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}
