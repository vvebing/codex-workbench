import { t } from "../../lib/i18n";
import type { UserInput } from "../../generated/v2/UserInput";
import type { JSONContent } from "@tiptap/core";
import type { Draft } from "./drafts";
import { textDocument } from "./editor-document";
import { hasSkillToken } from "./completion-token";
import { messageReferenceParts } from "./message-references";

/** Rebuild editable text, references and browser-readable images from a sent message. */
export function restoredMessage(
  content: UserInput[],
): Omit<Draft, "revision"> & { unavailableAttachments: boolean } {
  const inputs = content.filter((part) => part.type === "text");
  let text = inputs.map((part) => part.text).join("\n\n");
  const messageParts = inputs.flatMap((part, index) => [
    ...(index ? [{ text: "\n\n", reference: undefined }] : []),
    ...messageReferenceParts(part, content),
  ]);
  const skills = content
    .filter((part) => part.type === "skill")
    .map(({ name, path }) => ({ name, path }));
  const references = new Map<string, JSONContent>();
  for (const part of content) {
    if (part.type !== "skill" && part.type !== "mention") continue;
    const token = part.type === "skill" ? `$${part.name}` : `@${part.path}`;
    if (
      part.type === "skill"
        ? !hasSkillToken(text, part.name)
        : !text.includes(token)
    ) {
      const addition = `${text ? "\n\n" : ""}${token}`;
      text += addition;
      messageParts.push({ text: addition });
    }
    if (messageParts.some(({ reference }) => reference?.value === token))
      continue;
    references.set(token, {
      type: "reference",
      attrs: {
        kind:
          part.type === "skill"
            ? "skill"
            : part.path.startsWith("app://")
              ? "app"
              : "file",
        label: part.name,
        value: token,
        name: part.name,
        path: part.path,
      },
    });
  }
  const pattern = references.size
    ? new RegExp(
        "(" +
          [...references.keys()]
            .sort((a, b) => b.length - a.length)
            .map((value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
            .join("|") +
          ")",
        "g",
      )
    : undefined;
  const document = textDocument("");
  const paragraphs = document.content!;
  for (const { text: value, reference } of messageParts) {
    if (reference) {
      (paragraphs.at(-1)!.content ??= []).push({
        type: "reference",
        attrs: reference,
      });
      continue;
    }
    for (const [index, line] of value.split("\n").entries()) {
      if (index) paragraphs.push({ type: "paragraph" });
      const nodes = (pattern ? line.split(pattern) : [line])
        .filter(Boolean)
        .map((part) => references.get(part) ?? { type: "text", text: part });
      if (nodes.length) (paragraphs.at(-1)!.content ??= []).push(...nodes);
    }
  }
  const images = content.flatMap((part, index) =>
    part.type === "image" && "url" in part
      ? [
          {
            id: crypto.randomUUID(),
            name: t("原消息图片 {{value0}}", { value0: index + 1 }),
            url: part.url,
          },
        ]
      : [],
  );
  const unavailableAttachments = content.some(
    (part) =>
      part.type === "localImage" ||
      part.type === "localAudio" ||
      part.type === "audio" ||
      (part.type === "image" && !("url" in part)),
  );
  return { text, document, skills, images, unavailableAttachments };
}
