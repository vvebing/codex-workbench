import type { Reference } from "../composer/editor-document";
import { messageReferenceParts } from "../composer/message-references";

type MarkdownNode = {
  type: string;
  value?: string;
  url?: string;
  title?: string | null;
  alt?: string;
  label?: string;
  identifier?: string;
  children?: MarkdownNode[];
  data?: { hName: string; hProperties: { dataPromptReference: number } };
};

/** Protect selected mentions from Markdown punctuation inside their literal values. */
export function preparePromptReferences(
  ...args: Parameters<typeof messageReferenceParts>
) {
  const existingMarkers = new Set(args[0].text.match(/\uE000\d+:/g));
  let nonce = 0;
  while (existingMarkers.has(`\uE000${nonce}:`)) nonce++;
  const prefix = `\uE000${nonce}:`;
  const references: Reference[] = [];
  const source = messageReferenceParts(...args)
    .map(({ text, reference }) => {
      if (!reference) return text;
      const index = references.push(reference) - 1;
      return prefix + index + "\uE001";
    })
    .join("");

  const marker = new RegExp(prefix + "(\\d+)\uE001", "g");
  const restore = (text: string) =>
    text.replace(
      marker,
      (match, index: string) => references[Number(index)]?.value ?? match,
    );

  function plugin() {
    function transform(node: MarkdownNode, literal = false) {
      const insideLink =
        literal || node.type === "link" || node.type === "linkReference";
      for (const key of [
        "value",
        "url",
        "title",
        "alt",
        "label",
        "identifier",
      ] as const)
        if (node[key]) node[key] = restore(node[key]);
      if (!node.children) return;
      node.children = node.children.flatMap((child) => {
        if (insideLink || child.type !== "text" || !child.value) {
          transform(child, insideLink);
          return [child];
        }
        const parts: MarkdownNode[] = [];
        let offset = 0;
        for (const match of child.value.matchAll(marker)) {
          const index = Number(match[1]);
          const reference = references[index];
          if (!reference) continue;
          if (offset < match.index)
            parts.push({
              type: "text",
              value: child.value.slice(offset, match.index),
            });
          parts.push({
            type: "promptReference",
            data: {
              hName: "span",
              hProperties: { dataPromptReference: index },
            },
            children: [{ type: "text", value: reference.label }],
          });
          offset = match.index + match[0].length;
        }
        if (!parts.length) return [child];
        if (offset < child.value.length)
          parts.push({ type: "text", value: child.value.slice(offset) });
        return parts;
      });
    }
    return (node: MarkdownNode) => transform(node);
  }
  return { source, references, plugin };
}
