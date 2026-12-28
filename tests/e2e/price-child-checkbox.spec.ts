import { test, expect } from '@playwright/test';
import { navTo } from './helpers';

test('price list: project sub-items have leading checkboxes that control enabled state and which sub-items are available for orders', async ({ page }) => {
  await page.goto('/#/price');
  const mapCard = page.locator('.group-card', { hasText: '地图收集' });
  const sgRow = mapCard.locator('.price-item-row', { hasText: '四号谷地' });
  await expect(sgRow.locator('.price-item-price')).toContainText('¥160.00');
  await sgRow.getByRole('button', { name: '展开子项 四号谷地' }).click();

  const check = page.getByLabel('勾选子项 枢纽区');
  await expect(check).toBeChecked();
  await expect(page.getByLabel('勾选子项 供能高地')).toBeChecked();
  await check.uncheck();
  await expect(check).not.toBeChecked();
  await expect(sgRow.locator('.price-item-price')).toContainText('¥120.00');
  await expect(page.getByRole('switch', { name: '启用项目 枢纽区' })).toHaveAttribute('aria-checked', 'false');
  await expect(mapCard.locator('.child-row', { hasText: '枢纽区' })).toHaveClass(/is-disabled/);

  await check.check();
  await expect(sgRow.locator('.price-item-price')).toContainText('¥160.00');
  await expect(page.getByRole('switch', { name: '启用项目 枢纽区' })).toHaveAttribute('aria-checked', 'true');

  // after unchecking a sub-item it is no longer offered in the order picker, keeping the total consistent
  await check.uncheck();
  await expect(sgRow.locator('.price-item-price')).toContainText('¥120.00');
  await navTo(page, '代肝订单');
  await page.locator('.topbar').getByRole('button', { name: '新建订单' }).click();
  await expect(page.locator('#order-game')).not.toHaveValue('');
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker = page.locator('.modal-card');
  const top = picker.locator('.picker-item-parent', { hasText: '四号谷地' });
  await expect(top.locator('.picker-item-price')).toContainText('全部 ¥120.00');
  await top.getByRole('button', { name: '展开子项 四号谷地' }).click();
  const children = picker.locator('[data-testid^="picker-children-"]');
  await expect(children).not.toContainText('枢纽区');
  await expect(children).toContainText('供能高地');
});
