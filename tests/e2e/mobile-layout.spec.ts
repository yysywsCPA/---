import { test, expect, type Page } from '@playwright/test';
import { addManualMessage, createFreeOrder } from './helpers';

async function expectNoHorizontalOverflow(page: Page, label: string) {
  const info = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    bodyScrollWidth: document.body.scrollWidth,
  }));
  expect(info.scrollWidth, `${label} scrollWidth`).toBeLessThanOrEqual(info.innerWidth + 1);
  expect(info.bodyScrollWidth, `${label} body scrollWidth`).toBeLessThanOrEqual(info.innerWidth + 1);
}

test.use({ viewport: { width: 390, height: 844 } });

test('mobile layout: Android phone viewport keeps every page usable without horizontal overflow', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await expect(page.locator('.topbar-title')).toHaveText('首页');
  await expect(page.getByTestId('app-title-button')).toContainText('游戏代肝个人后台');
  await expectNoHorizontalOverflow(page, 'home');
  // home cards stack in a single column and the page scrolls vertically
  const cols = await page.locator('.home-grid').evaluate((el) => getComputedStyle(el).gridTemplateColumns);
  expect(cols.trim().split(/\s+/)).toHaveLength(1);
  const homePage = await page.getByTestId('home-page').evaluate((el) => ({ height: getComputedStyle(el).height, overflow: getComputedStyle(el).overflowY }));
  expect(homePage.overflow).not.toBe('hidden');
  await expect(page.locator('.sidebar .nav-item')).toHaveCount(5);
  // nav is a horizontally scrollable row on mobile
  const navOverflow = await page.locator('.nav-list').evaluate((el) => getComputedStyle(el).overflowX);
  expect(['auto', 'scroll']).toContain(navOverflow);
  await expect(page.getByTestId('home-revenue')).toBeVisible();
  // portrait touch targets and input sizing
  const navItemHeight = await page.locator('.nav-item').first().evaluate((el) => el.getBoundingClientRect().height);
  expect(navItemHeight).toBeGreaterThanOrEqual(40);
  const topButtonHeight = await page.locator('.topbar-actions .btn').first().evaluate((el) => el.getBoundingClientRect().height);
  expect(topButtonHeight).toBeGreaterThanOrEqual(42);

  // manual message modal fits the phone screen and manual entry works
  await page.locator('.topbar').getByRole('button', { name: '手动录入消息' }).click();
  const modal = page.locator('.modal-card');
  await expect(modal).toBeVisible();
  const modalBox = (await modal.boundingBox())!;
  expect(modalBox.x).toBeGreaterThanOrEqual(0);
  expect(modalBox.x + modalBox.width).toBeLessThanOrEqual(390 + 1);
  expect(await modal.locator('#msg-title').evaluate((el) => getComputedStyle(el).fontSize)).toBe('16px');
  await modal.locator('#msg-title').fill('手机端消息');
  await modal.locator('#msg-content').fill('在手机宽度下录入的消息');
  await modal.getByRole('button', { name: '保存消息' }).click();
  await expect(modal).toBeHidden();
  await expect(page.getByTestId('home-messages')).toContainText('手机端消息');
  await expectNoHorizontalOverflow(page, 'home with message');

  // messages page
  await page.locator('.nav-item', { hasText: '消息聚合' }).click();
  await expect(page.locator('.topbar-title')).toHaveText('消息聚合');
  await expect(page.locator('.msg-row')).toHaveCount(1);
  await expectNoHorizontalOverflow(page, 'messages');
  // platform groups work in portrait: add a second platform message, then collapse/expand its group
  await addManualMessage(page, { title: '手机端闲鱼消息', content: '来自闲鱼的消息', platformLabel: '闲鱼' });
  await expect(page.locator('.msg-group')).toHaveCount(2);
  const biliGroup = page.locator('.msg-group').nth(0);
  const xianyuGroup = page.locator('.msg-group').nth(1);
  await expect(biliGroup.locator('.msg-group-name')).toHaveText('B站');
  await expect(xianyuGroup.locator('.msg-group-name')).toHaveText('闲鱼');
  await expect(biliGroup.locator('.msg-row')).toHaveCount(1);
  await expect(xianyuGroup.locator('.msg-row')).toHaveCount(1);
  const groupHeadHeight = await biliGroup.locator('.msg-group-head').evaluate((el) => el.getBoundingClientRect().height);
  expect(groupHeadHeight).toBeGreaterThanOrEqual(40);
  await biliGroup.getByRole('button', { name: '收起平台分组 B站' }).click();
  await expect(biliGroup.locator('.msg-row')).toHaveCount(0);
  await expect(xianyuGroup.locator('.msg-row')).toHaveCount(1);
  await expectNoHorizontalOverflow(page, 'messages grouped');
  await biliGroup.getByRole('button', { name: '展开平台分组 B站' }).click();
  await expect(biliGroup.locator('.msg-row')).toHaveCount(1);

  // price page
  await page.locator('.nav-item', { hasText: '价目表管理' }).click();
  await expect(page.locator('.topbar-title')).toHaveText('价目表管理');
  await expect(page.locator('.group-card').first()).toBeVisible();
  await expectNoHorizontalOverflow(page, 'price');
  // game categories sit above projects in portrait
  const priceLayout = await page.evaluate(() => {
    const game = document.querySelector<HTMLElement>('.game-list-card')!.getBoundingClientRect();
    const detail = document.querySelector<HTMLElement>('.price-detail')!.getBoundingClientRect();
    return { gameBottom: game.bottom, detailTop: detail.top, gameX: game.x, detailX: detail.x, gameWidth: game.width, detailWidth: detail.width };
  });
  expect(priceLayout.gameBottom).toBeLessThanOrEqual(priceLayout.detailTop + 1);
  expect(priceLayout.gameX).toBeCloseTo(priceLayout.detailX, 0);
  expect(priceLayout.gameWidth).toBeCloseTo(priceLayout.detailWidth, 0);
  // item / sub-item hints are hidden with edit buttons kept
  await expect(page.locator('.price-item-desc')).toHaveCount(0);
  const editHintBtn = page.locator('.price-item-row', { hasText: '普托' }).getByRole('button', { name: '编辑提示 普托' });
  await expect(editHintBtn).toBeVisible();
  expect((await editHintBtn.boundingBox())!.height).toBeGreaterThanOrEqual(34);
  await page.locator('.group-card', { hasText: '地图收集' }).locator('.price-item-row', { hasText: '四号谷地' }).getByRole('button', { name: '展开子项 四号谷地' }).click();
  await expect(page.locator('.price-item-row.child-row').first()).toBeVisible();
  await expect(page.locator('.price-item-row.child-row').first().getByRole('button', { name: '编辑提示 枢纽区' })).toBeVisible();
  await expect(page.locator('.price-item-desc')).toHaveCount(0);
  await expectNoHorizontalOverflow(page, 'price expanded');

  // orders page & order creation flow
  await page.locator('.nav-item', { hasText: '代肝订单' }).click();
  await expect(page.locator('.topbar-title')).toHaveText('代肝订单');
  await expectNoHorizontalOverflow(page, 'orders');
  await expect(page.getByTestId('order-game-nav')).toBeVisible();
  await createFreeOrder(page, '手机端客户');
  await expect(page.locator('.detail-table')).toContainText('基建毕业蓝图');
  await expectNoHorizontalOverflow(page, 'order detail');
  // order form fits too
  await page.locator('.topbar').getByRole('button', { name: '新建订单' }).click();
  await expect(page.locator('.topbar-title')).toHaveText('新建订单');
  await expect(page.locator('#order-customer')).toBeVisible();
  await expectNoHorizontalOverflow(page, 'order form');

  // backup & sync page
  await page.locator('.nav-item', { hasText: '数据备份' }).click();
  await expect(page.locator('.topbar-title')).toHaveText('数据备份');
  await expect(page.getByTestId('sync-panel')).toBeVisible();
  await expect(page.getByTestId('sync-now')).toBeVisible();
  await expectNoHorizontalOverflow(page, 'backup');
});
