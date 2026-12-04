import { expect, test } from "@playwright/test";
import { once } from "node:events";
import { createMockServer } from "../fixtures/app-server";

test("keeps a single inline plan and shows the return control only away from the bottom", async ({
  page,
}) => {
  const fixture = createMockServer({ initialActiveOperations: true });
  fixture.listen(0, "127.0.0.1");
  await once(fixture, "listening");
  const address = fixture.address();
  if (!address || typeof address === "string") throw Error("No listener");

  try {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.route("**/codex-release", (route) =>
      route.fulfill({ json: { version: "0.160.0" } }),
    );
    await page.addInitScript(
      (url) =>
        localStorage.setItem(
          "codex-environments",
          JSON.stringify([
            {
              id: "local",
              name: "本机",
              kind: "local",
              url,
              autoConnect: true,
            },
          ]),
        ),
      `ws://127.0.0.1:${address.port}`,
    );

    const threadId = "mock-thread-010";
    await page.goto(`/?env=local&session=${threadId}`);
    const viewport = page.locator(
      '[data-slot="conversation-timeline"] > [data-radix-scroll-area-viewport]',
    );
    const turn = page.locator('[data-slot="conversation-turn"]').last();
    const footer = turn.locator('[data-slot="conversation-turn-footer"]');
    const progress = page.getByRole("region", { name: "本轮进度" });
    const jump = page.getByRole("button", { name: "回到底部" });
    const bottomGap = () =>
      viewport.evaluate(
        (el) => el.scrollHeight - el.scrollTop - el.clientHeight,
      );

    await expect(footer).toContainText("正在执行");
    await expect(progress).toHaveCount(0);
    await expect.poll(bottomGap).toBeLessThan(5);
    await viewport.hover({ position: { x: 24, y: 80 } });
    await page.mouse.wheel(0, -24);
    await expect.poll(bottomGap).toBeGreaterThan(10);
    await expect(jump).toBeHidden();
    const smallGap = await bottomGap();

    const turnId = await turn.getAttribute("data-turn-id");
    const emitUpdate = (id: string, text: string, startedAtMs: number) =>
      fixture.publish({
        method: "item/completed",
        params: {
          threadId,
          turnId,
          completedAtMs: startedAtMs + 10,
          item: {
            type: "agentMessage",
            id,
            text,
            phase: "commentary",
            startedAtMs,
          },
        },
      });
    emitUpdate("latest", "正在补充两项回归测试", 200);
    emitUpdate("delayed", "实现阶段执行记录。".repeat(150), 100);
    const updates = turn.locator(
      '[data-reading-id="delayed"], [data-reading-id="latest"]',
    );
    await expect(updates.first()).toHaveAttribute("data-reading-id", "delayed");
    await expect(
      page.getByText("正在补充两项回归测试", { exact: true }),
    ).toHaveCount(1);
    await expect(progress).toHaveCount(0);
    await expect.poll(bottomGap).toBeGreaterThan(smallGap + 96);
    await expect(jump).toBeVisible();

    const returnBounds = await jump.boundingBox();
    const viewportBounds = await viewport.boundingBox();
    if (!returnBounds || !viewportBounds)
      throw Error("Missing return control or viewport");
    expect(returnBounds.x).toBeGreaterThanOrEqual(
      viewportBounds.x + viewportBounds.width - 56,
    );

    const updatePlan = (testing: "inProgress" | "completed") =>
      fixture.publish({
        method: "turn/plan/updated",
        params: {
          threadId,
          turnId,
          explanation: null,
          plan: [
            { step: "实现防重复发送", status: "completed" },
            { step: "补回归测试", status: testing },
            {
              step: "交付修复结果",
              status: testing === "completed" ? "inProgress" : "pending",
            },
          ],
        },
      });
    const offset = await viewport.evaluate((el) => el.scrollTop);
    updatePlan("inProgress");
    await expect(
      footer.getByRole("region", { name: "本轮进度" }),
    ).toBeAttached();
    expect(await viewport.evaluate((el) => el.scrollTop)).toBeCloseTo(
      offset,
      0,
    );

    await jump.press("Enter");
    await expect(viewport).toBeFocused();
    await expect.poll(bottomGap).toBeLessThan(5);
    await expect(jump).toBeHidden();
    const expand = progress.getByRole("button");
    await expect(expand).toContainText("补回归测试");
    await expect(expand).toHaveAttribute("aria-expanded", "false");
    await expand.click();
    await expect(expand).toHaveAttribute("aria-expanded", "true");
    await expect(progress.getByRole("listitem")).toHaveText([
      "实现防重复发送已完成",
      "补回归测试执行中",
      "交付修复结果待执行",
    ]);
    await expect(progress.locator('[aria-current="step"]')).toContainText(
      "补回归测试",
    );
    updatePlan("completed");
    await expect(expand).toContainText("交付修复结果");
    await expect(progress.locator('[aria-current="step"]')).toContainText(
      "交付修复结果",
    );

    await page.setViewportSize({ width: 390, height: 720 });
    await expect(progress.locator('[aria-current="step"]')).toBeInViewport();
    await expect.poll(bottomGap).toBeLessThan(5);
    await viewport.hover({ position: { x: 24, y: 80 } });
    await page.mouse.wheel(0, -24);
    await expect.poll(bottomGap).toBeGreaterThan(10);
    await expect(jump).toBeHidden();
    await page.mouse.wheel(0, -240);
    await expect(jump).toBeVisible();
    const mobileReturn = await jump.boundingBox();
    expect(mobileReturn?.x).toBeGreaterThanOrEqual(334);
    expect(mobileReturn?.width).toBeGreaterThanOrEqual(44);

    fixture.publish({
      method: "turn/completed",
      params: {
        threadId,
        turn: { id: turnId, items: [], status: "completed" },
      },
    });
    await expect(footer).toContainText("已完成");
    await expect(progress).toHaveCount(0);
    await turn.getByRole("button", { name: "展开执行过程" }).click();
    await expect(updates).toHaveCount(2);
  } finally {
    fixture.close();
  }
});
