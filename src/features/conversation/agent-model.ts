import { getLocale, t } from "../../lib/i18n";
import type { ThreadItem } from "../../generated/v2/ThreadItem";
import type { Thread } from "../../generated/v2/Thread";
import type { CollabAgentStatus } from "../../generated/v2/CollabAgentStatus";
import { commandTitle } from "./operation";
import { agentMessageNotice, visibleAgentMessageText } from "./agent-message";

export interface AgentTaskModel {
  id: string;
  prompt: string | null;
  status: CollabAgentStatus | "unknown";
  message: string | null;
  model?: string;
  role?: string;
  nickname?: string;
}

export function directAgentTasks(
  thread: Thread,
  knownThreads: Readonly<Record<string, Thread>> = {},
): AgentTaskModel[] {
  const tasks = new Map<string, AgentTaskModel>();
  const ensure = (id: string) => {
    if (id === thread.id) return undefined;
    const known = knownThreads[id];
    if (known?.parentThreadId && known.parentThreadId !== thread.id)
      return undefined;
    let task = tasks.get(id);
    if (!task) {
      task = { id, prompt: null, status: "unknown", message: null };
      tasks.set(id, task);
    }
    if (known?.model) task.model = known.model;
    if (known?.agentRole) task.role = known.agentRole;
    if (known?.agentNickname) task.nickname = known.agentNickname;
    return task;
  };
  // Later copies of an item are authoritative after history merges.
  const items = new Map<string, ThreadItem>();
  for (const item of thread.turns.flatMap((turn) => turn.items)) {
    items.delete(item.id);
    items.set(item.id, item);
  }
  for (const item of items.values()) {
    if (item.type === "collabAgentToolCall") {
      if (item.senderThreadId !== thread.id) continue;
      for (const id of new Set([
        ...item.receiverThreadIds,
        ...Object.keys(item.agentsStates),
      ])) {
        const task = ensure(id);
        if (!task) continue;
        if (
          item.prompt &&
          ["spawnAgent", "followupTask", "sendInput"].includes(item.tool)
        )
          task.prompt = item.prompt;
        if (item.model) task.model = item.model;
        const state = item.agentsStates[id];
        if (state) {
          task.status = state.status;
          task.message = state.message;
        }
      }
    } else if (item.type === "subAgentActivity") {
      const task = ensure(item.agentThreadId);
      if (!task) continue;
      if (item.model) task.model = item.model;
      if (item.kind === "started") task.status = "running";
      if (item.kind === "completed") task.status = "completed";
      if (item.kind === "interrupted") task.status = "interrupted";
    }
  }
  for (const known of Object.values(knownThreads)) {
    if (known.parentThreadId === thread.id) {
      const task = ensure(known.id);
      if (task && !task.prompt) task.prompt = known.preview || null;
    }
  }
  for (const task of tasks.values()) {
    task.status = resolveAgentStatus(
      task.status,
      knownThreads[task.id],
    ) as AgentTaskModel["status"];
  }
  return [...tasks.values()];
}

export type AgentDisplayStatus = AgentTaskModel["status"] | "waiting";

/** One resolver for entry counts and rows; absent thread data is not completion. */
export function resolveAgentStatus(
  fallback: AgentTaskModel["status"],
  thread?: Thread,
  waiting = false,
): AgentDisplayStatus {
  if (waiting) return "waiting";
  if (thread?.status.type === "systemError") return "errored";
  const turn = thread?.turns.at(-1);
  if (thread?.status.type === "active" || turn?.status === "inProgress")
    return "running";
  if (turn?.status === "failed") return "errored";
  if (turn?.status === "completed") return "completed";
  if (turn?.status === "interrupted") return "interrupted";
  return fallback;
}

export function groupAgentTasks(
  agents: AgentTaskModel[],
  knownThreads: Readonly<Record<string, Thread>>,
  waitingIds: ReadonlySet<string>,
) {
  const groups = {
    waiting: [] as AgentTaskModel[],
    running: [] as AgentTaskModel[],
    preparing: [] as AgentTaskModel[],
    failed: [] as AgentTaskModel[],
    interrupted: [] as AgentTaskModel[],
    completed: [] as AgentTaskModel[],
    unknown: [] as AgentTaskModel[],
  };
  for (const agent of agents) {
    const status = resolveAgentStatus(
      agent.status,
      knownThreads[agent.id],
      waitingIds.has(agent.id),
    );
    const group =
      status === "errored" || status === "notFound"
        ? "failed"
        : status === "shutdown" || status === "interrupted"
          ? "interrupted"
          : status === "pendingInit"
            ? "preparing"
            : status;
    groups[group].push(agent);
  }
  return groups;
}

export function agentStatusCounts(
  agents: AgentTaskModel[],
  knownThreads: Readonly<Record<string, Thread>>,
  waitingIds: ReadonlySet<string>,
) {
  const groups = groupAgentTasks(agents, knownThreads, waitingIds);
  return {
    running: groups.running.length,
    completed: groups.completed.length,
    waiting: groups.waiting.length,
    failed: groups.failed.length,
    interrupted: groups.interrupted.length,
    preparing: groups.preparing.length,
    unknown: groups.unknown.length,
  };
}

export function latestAgentActivity(thread: Thread): string {
  const items = thread.turns.flatMap((turn) => turn.items);
  for (let index = items.length - 1; index >= 0; index--) {
    const item = items[index];
    switch (item.type) {
      case "commandExecution":
        return commandTitle(item);
      case "fileChange":
        return t("修改 {{value0}}", {
          value0:
            item.changes
              .map((change) => change.path)
              .join(getLocale() === "zh-CN" ? "、" : ", ") || t("文件"),
        });
      case "mcpToolCall":
        return t("调用 {{value0}}.{{value1}}", {
          value0: item.server,
          value1: item.tool,
        });
      case "dynamicToolCall":
        return t("调用 {{value0}}{{value1}}", {
          value0: item.namespace ? `${item.namespace}.` : "",
          value1: item.tool,
        });
      case "webSearch":
        return t("搜索 {{value0}}", { value0: item.query });
      case "agentMessage": {
        const text = visibleAgentMessageText(item);
        if (text?.trim()) return text;
        const notice = agentMessageNotice(item);
        if (notice) return notice;
        break;
      }
      case "plan":
        if (item.text.trim()) return item.text;
        break;
    }
  }
  return t("暂无活动记录");
}
