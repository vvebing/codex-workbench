import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import { describe, expect, it, vi } from "vitest";
import {
  FileAnchor,
  FileLinkProvider,
} from "../../src/features/files/FileLinkContext";
import { Markdown } from "../../src/features/conversation/Markdown";
import { preparePromptReferences } from "../../src/features/conversation/prompt-references";
import { fileLinkUrlTransform } from "../../src/features/files/file-links";

vi.mock("../../src/lib/runtime-context", () => ({
  useRuntime: () => ({ files: { open: vi.fn(async () => {}) } }),
}));

function markdown(text: string) {
  return createElement(ReactMarkdown, {
    children: text,
    urlTransform: fileLinkUrlTransform,
    components: { a: FileAnchor },
  });
}

describe("Markdown file anchor rendering", () => {
  it("keeps validated local URI anchors inside an originating timeline", () => {
    const html = renderToStaticMarkup(
      createElement(FileLinkProvider, {
        cwd: "/origin",
        threadId: "original",
        children: markdown(
          "[source](file:///origin/a%20b.ts#L4-L8) [web](https://example.com) `src/no-link.ts`",
        ),
      }),
    );
    expect(html).toContain('href="file:///origin/a%20b.ts#L4-L8"');
    expect(html).toContain('title="/origin/a b.ts"');
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain("<code>src/no-link.ts</code>");
    expect(html.match(/<a /g)).toHaveLength(2);
  });

  it("renders only the selected occurrence of a UTF-8 filename with Markdown punctuation", () => {
    const path = "/origin/中文 [draft] #100%.txt";
    const value = JSON.stringify(path);
    const prefix = "看看 👋 **";
    const start = Buffer.byteLength(prefix);
    const text = prefix + value + "** and " + value + " with `inline code`.";
    const html = renderToStaticMarkup(
      createElement(FileLinkProvider, {
        cwd: "/origin",
        threadId: "original",
        children: createElement(Markdown, {
          text,
          promptReferences: preparePromptReferences({
            type: "text",
            text,
            text_elements: [
              {
                byteRange: { start, end: start + Buffer.byteLength(value) },
                placeholder: "中文 [draft] #100%.txt",
              },
            ],
          }),
        }),
      }),
    );
    expect(html).toContain("<strong><a ");
    expect(html).toContain('title="/origin/中文 [draft] #100%.txt"');
    expect(html).toContain(">中文 [draft] #100%.txt</a></strong>");
    expect(html).toContain("and &quot;/origin/中文 [draft] #100%.txt&quot;");
    expect(html).toContain("<code>inline code</code>");
    expect(html.match(/<a /g)).toHaveLength(1);
  });

  it("keeps unsafe protocols sanitized and does not enable file protocols without origin", () => {
    const html = renderToStaticMarkup(
      markdown("[unsafe](javascript:alert) [file](file:///tmp/a.ts)"),
    );
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("file://");
    expect(html.match(/href=""/g)).toHaveLength(2);
  });
});
