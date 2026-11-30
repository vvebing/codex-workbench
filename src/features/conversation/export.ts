import { t } from "../../lib/i18n";
import type { Thread } from "../../generated/v2/Thread";
import type { UserInput } from "../../generated/v2/UserInput";
import { agentMessageNotice, visibleAgentMessageText } from "./agent-message";

function inputMarkdown(input: UserInput): string {
  switch (input.type) {
    case "text":
      return input.text;
    case "image":
      return "url" in input
        ? t("![图片]({{value0}})", { value0: input.url })
        : t("[图片：{{value0}}]", { value0: input.fileId });
    case "localImage":
      return t("[本地图片：{{value0}}]", { value0: input.path });
    case "audio":
      return "url" in input
        ? t("[音频]({{value0}})", { value0: input.url })
        : t("[音频：{{value0}}]", { value0: input.fileId });
    case "localAudio":
      return t("[本地音频：{{value0}}]", { value0: input.path });
    case "skill":
      return `$${input.name}`;
    case "mention":
      return `@${input.name}`;
  }
}
export function conversationMarkdown(thread: Thread): string {
  const title = (thread.name || thread.preview || t("新会话")).replace(
    /\s+/g,
    " ",
  );
  const sections = [
    `# ${title}`,
    t(
      "Session ID: {{value0}}\n\nThread ID: {{value1}}\n\n工作目录：{{value2}}",
      { value0: thread.sessionId, value1: thread.id, value2: thread.cwd },
    ),
  ];
  for (const turn of thread.turns) {
    for (const item of turn.items) {
      if (item.type === "userMessage")
        sections.push(
          t("## 用户\n\n{{value0}}", {
            value0: item.content.map(inputMarkdown).join("\n\n"),
          }),
        );
      else if (item.type === "agentMessage") {
        const text = visibleAgentMessageText(item);
        const notice = agentMessageNotice(item);
        const content = [text, notice]
          .filter((part) => part?.trim())
          .join("\n\n");
        if (content)
          sections.push(t("## 助手\n\n{{value0}}", { value0: content }));
      }
    }
  }
  return sections.join("\n\n") + "\n";
}
export function finalSummary(thread: Thread): string | null {
  for (const turn of [...thread.turns].reverse()) {
    if (turn.status !== "completed") continue;
    const messages = [...turn.items].reverse().flatMap((item) => {
      if (item.type !== "agentMessage") return [];
      const text = visibleAgentMessageText(item);
      return text?.trim() ? [{ text, phase: item.phase }] : [];
    });
    const final = messages.find((item) => item.phase === "final_answer");
    if (final) return final.text;
    const legacy = messages.find((item) => item.phase == null);
    if (legacy) return legacy.text;
  }
  return null;
}
export function exportFilename(thread: Thread): string {
  const title = (thread.name || thread.preview || t("新会话"))
    // eslint-disable-next-line no-control-regex -- Remove invalid filename characters.
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
    .replace(/\s+/g, " ")
    .replace(/[. ]+$/g, "")
    .slice(0, 80);
  return `${title || t("新会话")}-${thread.id.slice(0, 8)}.md`;
}

export async function copyFinalSummary(thread: Thread): Promise<void> {
  const text = finalSummary(thread);
  if (!text) throw new Error(t("此会话还没有已完成的最终总结。"));
  await navigator.clipboard.writeText(text);
}

export function exportText(
  text: string,
  filename: string,
  type = "text/plain",
) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
