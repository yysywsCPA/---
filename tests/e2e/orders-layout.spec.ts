import { test, expect } from '@playwright/test';

test('orders layout: game categories sit above the order list as horizontal cards (same pattern as price list)', async ({ page }) => {
  await page.goto('/#/orders');
  const nav = page.getByTestId('order-game-nav');
  const main = page.locator('.orders-main');
  await expect(nav).toBeVisible();
  await expect(main).toBeVisible();
  const layout = await page.evaluate(() => {
    const wrap = document.querySelector<HTMLElement>('.orders-layout')!;
    const navEl = document.querySelector<HTMLElement>('[data-testid="order-game-nav"]')!;
    const mainEl = document.querySelector<HTMLElement>('.orders-main')!;
    const listEl = document.querySelector<HTMLElement>('.order-game-list')!;
    const n = navEl.getBoundingClientRect();
    const m = mainEl.getBoundingClientRect();
    const w = wrap.getBoundingClientRect();
    return {
      wrapDisplay: getComputedStyle(wrap).display,
      wrapDirection: getComputedStyle(wrap).flexDirection,
      navPosition: getComputedStyle(navEl).position,
      listDisplay: getComputedStyle(listEl).display,
      navRect: { x: n.x, y: n.y, width: n.width, height: n.height, bottom: n.bottom },
      mainRect: { x: m.x, y: m.y, width: m.width },
      wrapRect: { x: w.x, width: w.width },
    };
  });
  expect(layout.wrapDisplay).toBe('flex');
  expect(layout.wrapDirection).toBe('column');
  expect(layout.navPosition).toBe('static');
  expect(layout.listDisplay).toBe('grid');
  // game categories bar is above the orders list, not a narrow left column
  expect(layout.navRect.bottom).toBeLessThanOrEqual(layout.mainRect.y + 1);
  expect(layout.navRect.x).toBeCloseTo(layout.mainRect.x, 0);
  expect(layout.navRect.width).toBeCloseTo(layout.wrapRect.width, 0);
  expect(layout.mainRect.width).toBeCloseTo(layout.wrapRect.width, 0);
  expect(layout.mainRect.width).toBeGreaterThan(900);

  // 全部订单 + 终末地 cards are laid out horizontally in the top bar
  const selects = page.locator('.order-game-select');
  await expect(selects).toHaveCount(2);
  const boxes = await selects.evaluateAll((els) => els.map((el) => el.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y, width: r.width })));
  expect(Math.abs(boxes[0].y - boxes[1].y)).toBeLessThan(2);
  expect(boxes[1].x).toBeGreaterThan(boxes[0].x + 100);
  await expect(selects.nth(0)).toContainText('全部订单');
  await expect(selects.nth(1)).toContainText('终末地');
});
