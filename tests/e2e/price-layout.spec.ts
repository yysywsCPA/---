import { test, expect } from '@playwright/test';

test('price list layout: game categories sit above the projects (not as a left column) and use horizontal cards', async ({ page }) => {
  await page.goto('/#/price');
  const gameCard = page.locator('.game-list-card');
  const detail = page.locator('.price-detail');
  await expect(gameCard).toBeVisible();
  await expect(detail).toBeVisible();
  const layout = await page.evaluate(() => {
    const wrap = document.querySelector<HTMLElement>('.price-layout')!;
    const gameCardEl = document.querySelector<HTMLElement>('.game-list-card')!;
    const detailEl = document.querySelector<HTMLElement>('.price-detail')!;
    const listEl = document.querySelector<HTMLElement>('.game-list')!;
    const g = gameCardEl.getBoundingClientRect();
    const d = detailEl.getBoundingClientRect();
    const w = wrap.getBoundingClientRect();
    return {
      wrapDisplay: getComputedStyle(wrap).display,
      wrapDirection: getComputedStyle(wrap).flexDirection,
      listDisplay: getComputedStyle(listEl).display,
      gameRect: { x: g.x, y: g.y, width: g.width, height: g.height, bottom: g.bottom },
      detailRect: { x: d.x, y: d.y, width: d.width, bottom: d.bottom },
      wrapRect: { x: w.x, width: w.width },
    };
  });
  expect(layout.wrapDisplay).toBe('flex');
  expect(layout.wrapDirection).toBe('column');
  expect(layout.listDisplay).toBe('grid');
  // game categories are above projects
  expect(layout.gameRect.bottom).toBeLessThanOrEqual(layout.detailRect.y + 1);
  // both span the full content width (not a narrow left sidebar)
  expect(layout.gameRect.x).toBeCloseTo(layout.detailRect.x, 0);
  expect(layout.gameRect.width).toBeCloseTo(layout.wrapRect.width, 0);
  expect(layout.detailRect.width).toBeCloseTo(layout.wrapRect.width, 0);
  expect(layout.detailRect.width).toBeGreaterThan(900);
  // game card is no longer sticky left column
  const position = await gameCard.evaluate((el) => getComputedStyle(el).position);
  expect(position).toBe('static');

  // with two games, cards are laid out horizontally in the top bar
  await page.getByRole('button', { name: '新建游戏分类' }).first().click();
  const modal = page.locator('.modal-card');
  await modal.locator('#game-name').fill('第二游戏');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const items = page.locator('.game-item');
  await expect(items).toHaveCount(2);
  const boxes = await items.evaluateAll((els) => els.map((el) => el.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y, width: r.width })));
  expect(Math.abs(boxes[0].y - boxes[1].y)).toBeLessThan(2);
  expect(boxes[1].x).toBeGreaterThan(boxes[0].x + 100);
  // project area is directly below the game bar
  const detailTop = await detail.evaluate((el) => el.getBoundingClientRect().top);
  const gameBottom = await gameCard.evaluate((el) => el.getBoundingClientRect().bottom);
  expect(gameBottom).toBeLessThanOrEqual(detailTop + 1);
});
