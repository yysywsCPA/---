import { test, expect } from '@playwright/test';

test('price list: association is configured on group-level projects only, and sub-items edit their own settings', async ({ page }) => {
  await page.goto('/#/price');

  // create 开荒分组 with a group-level bundle project 四号谷地拓荒 and a sub-item 矿点
  await page.getByRole('button', { name: '新建分组' }).first().click();
  let modal = page.locator('.modal-card');
  await modal.locator('#group-name').fill('开荒分组');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const card = page.locator('.group-card', { hasText: '开荒分组' });
  await card.getByRole('button', { name: '添加项目' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.getByText('关联其他代肝项目（可多选）')).toBeVisible();
  await modal.locator('#item-name').fill('四号谷地拓荒');
  await modal.getByRole('switch', { name: '价格由子项目合计' }).click();
  await modal.locator('#item-unit').fill('套');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();

  const parentRow = card.locator('.price-item-row', { hasText: '四号谷地拓荒' });
  await parentRow.getByRole('button', { name: '添加子项' }).click();
  modal = page.locator('.modal-card');
  // sub-item add/edit modal only edits its own settings, no association controls
  await expect(modal.getByText('关联其他代肝项目（可多选）')).toHaveCount(0);
  await expect(modal.getByTestId('item-link-options')).toHaveCount(0);
  await expect(modal.locator('#item-price')).toBeVisible();
  await modal.locator('#item-name').fill('矿点');
  await modal.locator('#item-price').fill('20');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(parentRow.locator('.price-item-price')).toContainText('¥20.00');

  await parentRow.getByRole('button', { name: '展开子项 四号谷地拓荒' }).click();
  const childRow = card.locator('.price-children .child-row', { hasText: '矿点' });
  await expect(childRow.locator('.price-item-price')).toContainText('¥20.00');

  // editing the sub-item keeps the price field and has no association UI
  await childRow.getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.getByText('关联其他代肝项目（可多选）')).toHaveCount(0);
  await expect(modal.getByTestId('item-link-options')).toHaveCount(0);
  await expect(modal.locator('#item-price')).toHaveValue('20.00');
  await modal.locator('#item-price').fill('25');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(childRow.locator('.price-item-price')).toContainText('¥25.00');
  await expect(parentRow.locator('.price-item-price')).toContainText('¥25.00');

  // the group-level project edit modal still configures associations
  await parentRow.getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.getByText('关联其他代肝项目（可多选）')).toBeVisible();
  await expect(modal.getByTestId('item-link-options')).toBeVisible();
  await modal.getByRole('button', { name: '取消' }).click();
  await expect(modal).toBeHidden();
});
