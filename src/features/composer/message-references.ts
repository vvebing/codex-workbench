import type { JSONContent } from "@tiptap/core";
import type { TextElement } from "../../generated/v2/TextElement";
import type { UserInput } from "../../generated/v2/UserInput";
import type { Reference } from "./editor-document";

type TextInput = Extract<UserInput, { type: "text" }>;
type MessagePart = { text: string; reference?: Reference };
const encoder = new TextEncoder();

export function referenceFileName(path: string) {
  return path.split(/[\\/]/).at(-1) || path;
}

/** Persist the display label alongside the original, model-facing UTF-8 text. */
export function documentTextElements(
  document: JSONContent | undefined,
  text: string,
): TextElement[] {
  if (!document?.content) return [];
  const elements: TextElement[] = [];
  let rebuilt = "";
  let end = 0;
  for (const [index, paragraph] of document.content.entries()) {
    if (index) {
      rebuilt += "\n";
      end++;
    }
    for (const node of paragraph.content ?? []) {
      const value =
        node.type === "reference"
          ? node.attrs?.value
          : node.type === "hardBreak"
            ? "\n"
            : node.text;
      if (typeof value !== "string") continue;
      const start = end;
      rebuilt += value;
      end += encoder.encode(value).length;
      if (node.type !== "reference" || start === end) continue;
      const { kind, path, name } = node.attrs!;
      if (kind === "file" && typeof path === "string")
        elements.push({
          byteRange: { start, end },
          placeholder: referenceFileName(path),
        });
      if (kind === "skill" && value === "$" + name)
        elements.push({ byteRange: { start, end }, placeholder: value });
    }
  }
  return rebuilt === text ? elements : [];
}

function referenceAt(
  value: string,
  label: string,
  skills: UserInput[],
): Reference | undefined {
  if (value === label && /^\$\S+$/.test(value)) {
    const name = value.slice(1);
    const skill = skills.find(
      (input): input is Extract<UserInput, { type: "skill" }> =>
        input.type === "skill" && input.name === name,
    );
    return { kind: "skill", label: name, value, name, path: skill?.path ?? "" };
  }
  let path: unknown = value;
  if (value.startsWith('"')) {
    try {
      path = JSON.parse(value);
    } catch {
      return;
    }
  }
  if (
    typeof path !== "string" ||
    !/^(?:\/(?!\/)|[a-z]:[\\/])/i.test(path) ||
    referenceFileName(path) !== label
  )
    return;
  return { kind: "file", label, value, name: label, path };
}

export function messageReferenceParts(
  input: TextInput,
  skills: UserInput[] = [],
): MessagePart[] {
  if (!input.text_elements?.length) return [{ text: input.text }];
  const bytes = encoder.encode(input.text);
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  const parts: MessagePart[] = [];
  let offset = 0;
  const elements = [...input.text_elements].sort(
    (a, b) => a.byteRange.start - b.byteRange.start,
  );
  for (const {
    byteRange: { start, end },
    placeholder,
  } of elements) {
    if (
      !placeholder ||
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < offset ||
      start >= end ||
      end > bytes.length
    )
      continue;
    try {
      const value = decoder.decode(bytes.subarray(start, end));
      const reference = referenceAt(value, placeholder, skills);
      if (!reference) continue;
      if (offset < start)
        parts.push({ text: decoder.decode(bytes.subarray(offset, start)) });
      parts.push({ text: value, reference });
      offset = end;
    } catch {
      // Ignore a legacy or malformed range that splits a UTF-8 character.
    }
  }
  if (offset < bytes.length)
    parts.push({ text: decoder.decode(bytes.subarray(offset)) });
  return parts;
}
