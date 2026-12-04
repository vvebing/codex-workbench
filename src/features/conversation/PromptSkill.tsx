import { useState } from "react";
import { Tooltip } from "radix-ui";
import { useRuntime } from "../../lib/runtime-context";
import type { SkillsListResponse } from "../../generated/v2/SkillsListResponse";
import { useFileLinkOrigin } from "../files/FileLinkContext";
import { useStore } from "../../components/hooks";
import { t } from "../../lib/i18n";

export function PromptSkill({ name, path }: { name: string; path: string }) {
  const runtime = useRuntime();
  const cwd = useFileLinkOrigin()?.cwd;
  const [detail, setDetail] = useState<{ epoch: number; text: string }>();
  const { epoch, status } = useStore(runtime.connection);

  return (
    <Tooltip.Provider delayDuration={250}>
      <Tooltip.Root
        onOpenChange={(open) => {
          if (!open || detail?.epoch === epoch) return;
          if (status !== "connected") return;
          void runtime.connection.client
            .request<SkillsListResponse>("skills/list", {
              cwds: cwd ? [cwd] : [],
            })
            .then((response) => {
              if (runtime.connection.getSnapshot().epoch !== epoch) return;
              const matches = response.data
                .flatMap((entry) => entry.skills)
                .filter(
                  (entry) =>
                    entry.name === name && (!path || entry.path === path),
                );
              const skill =
                new Map(matches.map((entry) => [entry.path, entry])).size === 1
                  ? matches[0]
                  : undefined;
              setDetail({
                epoch,
                text: skill?.shortDescription || skill?.description || "",
              });
            })
            .catch(() => {
              if (runtime.connection.getSnapshot().epoch === epoch)
                setDetail({ epoch, text: "" });
            });
        }}
      >
        <Tooltip.Trigger asChild>
          <span
            tabIndex={0}
            className="rounded-sm bg-hover px-1 text-accent outline-offset-2 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-accent"
          >
            ${name}
          </span>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            sideOffset={6}
            className="z-50 max-w-[min(24rem,calc(100vw-24px))] rounded-md border border-border bg-elevated px-2 py-1.5 text-control text-foreground [overflow-wrap:anywhere]"
          >
            {detail?.epoch === epoch
              ? detail.text || t("暂无技能描述")
              : status === "connected"
                ? t("正在加载…")
                : t("连接后可读取列表")}
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}
