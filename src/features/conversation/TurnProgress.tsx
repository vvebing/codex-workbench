import { useCallback, useId, useLayoutEffect, useRef } from "react";
import { Check, ChevronRight, Circle, Dot } from "lucide-react";
import { useStoreSelector } from "../../components/hooks";
import { Button } from "../../components/ui";
import { t } from "../../lib/i18n";
import { useRuntime } from "../../lib/runtime-context";
import type { SessionsState } from "../sessions/state";
import { BEFORE_EXECUTION_LAYOUT } from "./AnimatedExecution";

export function TurnProgress({
  threadId,
  turnId,
  status,
  timing,
  expanded,
  onToggle,
}: {
  threadId: string;
  turnId: string;
  status: string;
  timing: string | null;
  expanded: boolean;
  onToggle: () => void;
}) {
  const { sessions } = useRuntime();
  const list = useRef<HTMLOListElement>(null);
  const listId = useId();
  const plan = useStoreSelector(
    sessions,
    useCallback(
      (state: SessionsState) => state.plans[threadId]?.[turnId],
      [threadId, turnId],
    ),
  );
  const current = plan?.findIndex((step) => step.status === "inProgress") ?? -1;
  useLayoutEffect(() => {
    const element = list.current;
    const entry = expanded ? element?.children.item(current) : null;
    if (!element || !entry) return;
    const bounds = element.getBoundingClientRect();
    const selected = entry.getBoundingClientRect();
    // Reveal this step within the list while leaving the conversation position alone.
    if (selected.top < bounds.top)
      element.scrollTop += selected.top - bounds.top;
    else if (selected.bottom > bounds.bottom)
      element.scrollTop += selected.bottom - bounds.bottom;
  }, [expanded, current]);
  if (!plan?.length)
    return (
      <span>
        {status}
        {timing && ` · ${timing}`}
      </span>
    );

  return (
    <section
      data-slot="turn-progress"
      aria-label={t("本轮进度")}
      className="w-full min-w-0"
    >
      <div className="flex flex-wrap items-center gap-x-2">
        <Button
          type="button"
          variant="quiet"
          size="sm"
          className="min-w-0 max-w-full justify-start text-left"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={(event) => {
            event.currentTarget.dispatchEvent(
              new Event(BEFORE_EXECUTION_LAYOUT, { bubbles: true }),
            );
            onToggle();
          }}
        >
          <ChevronRight
            aria-hidden="true"
            size={14}
            className={`shrink-0 ${expanded ? "rotate-90" : ""}`}
          />
          <span className="shrink-0">{status}</span>
          <span className="min-w-0 truncate font-normal">
            {plan[current]?.step ?? t("本轮计划")}
          </span>
        </Button>
        {timing && <span>{timing}</span>}
      </div>
      <ol
        id={listId}
        ref={list}
        hidden={!expanded}
        tabIndex={expanded ? 0 : undefined}
        className="mt-1 max-h-[26dvh] w-fit max-w-full overflow-y-auto overscroll-contain text-caption"
      >
        {plan.map((step, index) => {
          const done = step.status === "completed";
          const running = step.status === "inProgress";
          const Icon = done ? Check : running ? Dot : Circle;
          return (
            <li
              key={index}
              aria-current={index === current ? "step" : undefined}
              className={`flex items-start gap-2 rounded-md px-2 py-1.5 ${index === current ? "bg-selected font-medium text-foreground" : ""}`}
            >
              <Icon
                aria-hidden="true"
                size={14}
                className={`mt-0.5 shrink-0 ${done || running ? "text-accent" : "text-muted"}`}
              />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {step.step}
              </span>
              <span className="shrink-0 text-muted">
                {done ? t("已完成") : running ? t("执行中") : t("待执行")}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
