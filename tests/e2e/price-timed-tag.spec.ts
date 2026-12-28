import { test, expect } from '@playwright/test';
import { navTo } from './helpers';

test('price list: timed tag disables the project at expiry, moves it below active siblings and folds it into an expandable expired section', async ({ page }) => {
  await page.goto('/#/price');

  await page.getByRole('button', { name: '新建分组' }).first().click();
  let modal = page.locator('.modal-card');
  await modal.locator('#group-name').fill('限时测试');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const card = page.locator('.group-card', { hasText: '限时测试' });

  const expiry = await page.evaluate(() => {
    const d = new Date(Date.now() + 3500);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  });

  // timed project first, normal project second
  await card.getByRole('button', { name: '添加项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('限时项目');
  await modal.locator('#item-price').fill('100');
  await modal.getByLabel('启用限时标签').check();
  await modal.locator('#item-tag-expires').fill(expiry);
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();

  await card.getByRole('button', { name: '添加项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('常驻项目');
  await modal.locator('#item-price').fill('200');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();

  const timedRow = card.locator('.price-item-row', { hasText: '限时项目' });
  await expect(timedRow).toContainText('限时：');
  const activeNames = async () =>
    await card.locator('.price-items > .price-item-row .price-item-name').allTextContents();
  expect(await activeNames()).toEqual(['限时项目', '常驻项目']);

  // once the expiry time arrives the project is auto-disabled, moved below active items and hidden from the default list
  await expect(timedRow).toHaveCount(0, { timeout: 12000 });
  const toggle = card.getByRole('button', { name: '展开已到期项目 限时测试' });
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(await activeNames()).toEqual(['常驻项目']);

  // expanding the expired section reveals the disabled project below the active one
  await toggle.click();
  await expect(card.getByRole('button', { name: '收起已到期项目 限时测试' })).toHaveAttribute('aria-expanded', 'true');
  const revealed = card.locator('.price-item-row', { hasText: '限时项目' });
  await expect(revealed).toBeVisible({ timeout: 6000 });
  await expect(revealed).toContainText('已停用');
  await expect(revealed).toContainText('（已到期）');
  expect(await activeNames()).toEqual(['常驻项目', '限时项目']);
  await expect(revealed.getByRole('switch', { name: '启用项目 限时项目' })).toHaveAttribute('aria-checked', 'false');

  // expired/disabled project is no longer offered in the new-order picker
  await navTo(page, '代肝订单');
  await page.locator('.topbar').getByRole('button', { name: '新建订单' }).click();
  await expect(page.locator('#order-game')).not.toHaveValue('');
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker = page.locator('.modal-card');
  await expect(picker).not.toContainText('限时项目');
});
