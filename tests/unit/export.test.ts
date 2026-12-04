import { expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Item } from "../../src/features/conversation/Timeline";
import { pendingAsyncQuestions } from "../../src/features/conversation/async-questions";
import { latestAgentActivity } from "../../src/features/conversation/agent-model";
import { matchLoadedThread } from "../../src/features/navigation/search-results";
import type { AgentMessageDisplay } from "../../src/generated/v2/AgentMessageDisplay";
import {
  conversationMarkdown,
  finalSummary,
  exportFilename,
} from "../../src/features/conversation/export";
import type { Thread } from "../../src/generated/v2/Thread";
import type { Turn } from "../../src/generated/v2/Turn";
import type { ThreadItem } from "../../src/generated/v2/ThreadItem";
vi.mock("../../src/features/conversation/PromptSkill", () => ({
  PromptSkill: ({ name }: { name: string }) => `$${name}`,
}));

const agent = (
  text: string,
  phase: "final_answer" | "commentary" | null,
): Extract<ThreadItem, { type: "agentMessage" }> => ({
  type: "agentMessage",
  id: text,
  text,
  phase,
  moderation: null,
  memoryCitation: null,
  delivery: null,
  questions: null,
});
const turn = (
  items: ThreadItem[],
  status: Turn["status"] = "completed",
): Turn => ({
  id: "t",
  rootTurnId: null,
  items,
  itemsView: "full",
  status,
  error: null,
  startedAt: 1,
  completedAt: 2,
  durationMs: 1000,
});
const thread = (turns: Turn[]): Thread =>
  ({
    id: "thread-123",
    sessionId: "session-456",
    name: "测试会话",
    preview: "",
    cwd: "/demo",
    turns,
  }) as Thread;
it("exports all user and assistant messages in order with Markdown intact", () => {
  const history = thread([
    turn([
      {
        type: "userMessage",
        id: "u",
        clientId: null,
        content: [
          { type: "text", text: "请检查", text_elements: [] },
          { type: "image", url: "https://example.test/image.png" },
          { type: "audio", url: "https://example.test/audio.wav" },
          { type: "audio", fileId: "file-audio-1" },
        ],
      },
      agent("正在检查", "commentary"),
      { type: "reasoning", id: "r", summary: ["内部思考"], content: [] },
      agent("## 结果\n\n```ts\nconst x = 1;\n```", "final_answer"),
    ]),
  ]);
  const markdown = conversationMarkdown(history);
  expect(markdown).toContain("Session ID: session-456");
  expect(markdown).toContain("Thread ID: thread-123");
  expect(markdown).toContain("![图片](https://example.test/image.png)");
  expect(markdown).toContain("[音频](https://example.test/audio.wav)");
  expect(markdown).toContain("[音频：file-audio-1]");
  expect(markdown.indexOf("请检查")).toBeLessThan(markdown.indexOf("正在检查"));
  expect(markdown.indexOf("正在检查")).toBeLessThan(
    markdown.indexOf("## 结果"),
  );
  expect(markdown).toContain("```ts\nconst x = 1;\n```");
  expect(markdown).not.toContain("内部思考");
});
it.each(["请用 $review 检查", ""])(
  "renders legacy skill metadata without a duplicate footer for %j",
  (text) => {
    const rendered = renderToStaticMarkup(
      createElement(Item, {
        item: {
          type: "userMessage",
          id: "historical-skill",
          clientId: null,
          content: [
            { type: "text", text, text_elements: [] },
            { type: "skill", name: "review", path: "/skills/review/SKILL.md" },
          ],
        },
      }),
    );
    expect(rendered.match(/review/g)).toHaveLength(1);
    expect(rendered).toContain(text || "$review");
  },
);

it("copies the latest completed final answer without commentary or partial streaming", () => {
  const history = thread([
    turn([agent("旧总结", "final_answer")]),
    turn([agent("最终总结", "final_answer"), agent("补充进度", "commentary")]),
    turn([agent("未完成", "final_answer")], "inProgress"),
  ]);
  expect(finalSummary(history)).toBe("最终总结");
  expect(finalSummary(thread([turn([agent("旧模型回复", null)])]))).toBe(
    "旧模型回复",
  );
  expect(
    finalSummary(thread([turn([agent("只有进度", "commentary")])])),
  ).toBeNull();
});
it.each<{ display: AgentMessageDisplay; notice: string }>([
  {
    display: {
      mode: "hide",
      version: 1,
      replacement: { kind: "wellbeingPromptHelpline" },
    },
    notice: "此回复已隐藏。如需支持，请联系当地心理援助热线。",
  },
  {
    display: {
      mode: "block",
      version: 1,
      reason: { kind: "protection", protectionType: "test" },
    },
    notice: "此回复已被拦截。",
  },
])(
  "honors $display.mode across the timeline, export, search, and agent activity",
  ({ display, notice }) => {
    const item = {
      ...agent("synthetic private response", "final_answer"),
      id: "moderated-message",
      moderation: { moderated: true, display },
      questions: [{ title: "synthetic private question", options: ["A"] }],
    };
    const history = thread([turn([item])]);
    const html = renderToStaticMarkup(
      createElement(Item, { item, streaming: true }),
    );
    expect(html).toContain(notice);
    expect(html).not.toContain(item.text);
    expect(conversationMarkdown(history)).toContain(notice);
    expect(conversationMarkdown(history)).not.toContain(item.text);
    expect(finalSummary(history)).toBeNull();
    expect(matchLoadedThread(history, item.text)).toBeNull();
    expect(latestAgentActivity(history)).toBe(notice);
    expect(pendingAsyncQuestions(history)).toEqual([]);
  },
);
it("keeps a shown response readable and includes its support annotation", () => {
  const item = {
    ...agent("visible response", "final_answer"),
    moderation: {
      moderated: true,
      display: {
        mode: "show",
        version: 1,
        trustedContacts: "skip",
        annotation: { kind: "wellbeingHelpline", subject: "answer" },
      } satisfies AgentMessageDisplay,
    },
  };
  const history = thread([turn([item])]);
  expect(conversationMarkdown(history)).toContain(item.text);
  expect(conversationMarkdown(history)).toContain(
    "如需支持，请联系当地心理援助热线。",
  );
  expect(finalSummary(history)).toBe(item.text);
});
it("uses safe Markdown filenames", () => {
  expect(exportFilename({ ...thread([]), name: "测试/会话:*?\n标题" })).toBe(
    "测试_会话____标题-thread-1.md",
  );
});
