import { test, expect } from '@playwright/test';

test('perf: no 1s polling timers without pending timed tags, and timed tags still expire at their scheduled time', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __intervals: Array<number | undefined>; __timeouts: Array<number | undefined> };
    w.__intervals = [];
    w.__timeouts = [];
    const origInterval = window.setInterval.bind(window);
    window.setInterval = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) => {
      w.__intervals.push(timeout);
      return origInterval(handler, timeout, ...(args as never[]));
    }) as typeof window.setInterval;
    const origTimeout = window.setTimeout.bind(window);
    window.setTimeout = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) => {
      w.__timeouts.push(timeout);
      return origTimeout(handler, timeout, ...(args as never[]));
    }) as typeof window.setTimeout;
  });

  // 价目表没有限时项目时：不创建 1 秒轮询定时器（不再每秒空转 / 整页重渲染）
  await page.goto('/#/price');
  await expect(page.locator('.page-title')).toHaveText('价目表管理');
  await page.waitForTimeout(2200);
  const intervalsBefore = await page.evaluate(
    () => (window as unknown as { __intervals: Array<number | undefined> }).__intervals.filter((d) => d === 1000).length,
  );
  expect(intervalsBefore).toBe(0);

  // 首页同样不创建 1 秒轮询定时器
  await page.goto('/#/home');
  await expect(page.locator('[data-testid="home-page"]')).toBeVisible();
  await page.waitForTimeout(1500);
  const intervalsHome = await page.evaluate(
    () => (window as unknown as { __intervals: Array<number | undefined> }).__intervals.filter((d) => d === 1000).length,
  );
  expect(intervalsHome).toBe(0);

  // 添加一个 2.5 秒后到期的限时项目：到期仍会自动停用、下移并折叠隐藏
  await page.goto('/#/price');
  await page.getByRole('button', { name: '新建分组' }).first().click();
  let modal = page.locator('.modal-card');
  await modal.locator('#group-name').fill('定时调度测试');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const card = page.locator('.group-card', { hasText: '定时调度测试' });

  const expiry = await page.evaluate(() => {
    const d = new Date(Date.now() + 2500);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  });
  await card.getByRole('button', { name: '添加项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('定时到期项目');
  await modal.locator('#item-price').fill('100');
  await modal.getByLabel('启用限时标签').check();
  await modal.locator('#item-tag-expires').fill(expiry);
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(card.locator('.price-item-row', { hasText: '定时到期项目' })).toBeVisible();

  // 到期后自动停用并移入「已到期项目」折叠区（由按到期时间调度的定时器驱动，无每秒轮询）
  await expect(card.locator('.price-item-row', { hasText: '定时到期项目' })).toHaveCount(0, { timeout: 12000 });
  const toggle = card.getByRole('button', { name: '展开已到期项目 定时调度测试' });
  await expect(toggle).toBeVisible();
  await toggle.click();
  const revealed = card.locator('.price-item-row', { hasText: '定时到期项目' });
  await expect(revealed).toBeVisible();
  await expect(revealed).toContainText('已停用');
  await expect(revealed).toContainText('（已到期）');

  // 到期处理完成后不再残留 1 秒轮询：再等待一段时间，新建的 1 秒定时器数量不增加
  const oneSecBefore = await page.evaluate(
    () => (window as unknown as { __intervals: Array<number | undefined> }).__intervals.filter((d) => d === 1000).length,
  );
  await page.waitForTimeout(2200);
  const oneSecAfter = await page.evaluate(
    () => (window as unknown as { __intervals: Array<number | undefined> }).__intervals.filter((d) => d === 1000).length,
  );
  expect(oneSecAfter).toBe(oneSecBefore);
});
