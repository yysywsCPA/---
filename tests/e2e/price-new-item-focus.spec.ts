import { test, expect } from '@playwright/test';

test('price list: new item modal focuses the project name input and keeps focus instead of stealing it to the group select', async ({ page }) => {
  await page.goto('/#/price');
  const hostCard = page.locator('.group-card', { hasText: '托管' });
  await hostCard.getByRole('button', { name: '添加项目' }).click();
  const modal = page.locator('.modal-card');
  await expect(modal).toBeVisible();
  await expect(modal.locator('.modal-title')).toHaveText('新建价目项目');

  // 打开后焦点应在「项目名称」，而不是第一个「所属分组」下拉框
  await expect.poll(() => page.evaluate(() => document.activeElement?.id ?? '')).toBe('item-name');

  // 价目表页面每秒刷新一次时间状态：等待超过 1 个周期后焦点仍不能被抢回分组下拉框
  await page.waitForTimeout(1300);
  expect(await page.evaluate(() => document.activeElement?.id ?? '')).toBe('item-name');

  // 直接键入即可输入项目名称，无需先手动点选
  await page.keyboard.type('焦点测试项目');
  await expect(modal.locator('#item-name')).toHaveValue('焦点测试项目');
  await page.waitForTimeout(1300);
  expect(await page.evaluate(() => document.activeElement?.id ?? '')).toBe('item-name');
  await expect(modal.locator('#item-name')).toHaveValue('焦点测试项目');

  // 分组下拉框仍可手动选中，且选中后不会被抢走焦点
  await modal.locator('#item-group').selectOption({ index: 0 });
  await modal.locator('#item-group').focus();
  await page.waitForTimeout(1300);
  expect(await page.evaluate(() => document.activeElement?.id ?? '')).toBe('item-group');
  await modal.locator('#item-name').click();
  await page.waitForTimeout(1300);
  expect(await page.evaluate(() => document.activeElement?.id ?? '')).toBe('item-name');

  // 「继续添加下一个」后焦点回到项目名称
  await modal.locator('#item-price').fill('12');
  await modal.getByTestId('item-save-continue').click();
  await expect(modal.locator('#item-name')).toHaveValue('');
  await expect.poll(() => page.evaluate(() => document.activeElement?.id ?? '')).toBe('item-name');
  await page.waitForTimeout(1300);
  expect(await page.evaluate(() => document.activeElement?.id ?? '')).toBe('item-name');
  await modal.getByRole('button', { name: '取消' }).click();
  await expect(modal).toBeHidden();

  // 子项弹窗同样优先聚焦项目名称
  const mapCard = page.locator('.group-card', { hasText: '地图收集' });
  const sihaoRow = mapCard.locator('.price-item-row', { hasText: '四号谷地' });
  await sihaoRow.getByRole('button', { name: '展开子项 四号谷地' }).click();
  await sihaoRow.getByRole('button', { name: '添加子区域' }).click();
  const childModal = page.locator('.modal-card');
  await expect(childModal).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.activeElement?.id ?? '')).toBe('item-name');
  await page.waitForTimeout(1300);
  expect(await page.evaluate(() => document.activeElement?.id ?? '')).toBe('item-name');
});
