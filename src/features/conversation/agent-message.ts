import type { ThreadItem } from "../../generated/v2/ThreadItem";
import { t } from "../../lib/i18n";

type AgentMessage = Extract<ThreadItem, { type: "agentMessage" }>;

export function visibleAgentMessageText(item: AgentMessage): string | null {
  const display = item.moderation?.display;
  return display == null || display.mode === "show" ? item.text : null;
}

export function agentMessageNotice(item: AgentMessage): string | null {
  const display = item.moderation?.display;
  if (!display) return null;
  if (display.mode === "show")
    return display.annotation?.kind === "wellbeingHelpline"
      ? t("如需支持，请联系当地心理援助热线。")
      : null;
  if (display.mode === "hide")
    return display.replacement?.kind === "wellbeingPromptHelpline"
      ? t("此回复已隐藏。如需支持，请联系当地心理援助热线。")
      : t("此回复已隐藏。");
  return t("此回复已被拦截。");
}
