import { test, expect } from '@playwright/test';

test('price list: sub-items in any group can choose their own map/category during add and edit', async ({ page }) => {
  await page.goto('/#/price');

  await page.getByRole('button', { name: '新建分组' }).first().click();
  let modal = page.locator('.modal-card');
  await modal.locator('#group-name').fill('开荒套餐');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const card = page.locator('.group-card', { hasText: '开荒套餐' });

  // bundle project in a non-任务 group
  await card.getByRole('button', { name: '添加项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('开荒测试');
  await modal.getByRole('switch', { name: '价格由子项目合计' }).click();
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const parentRow = card.locator('.price-item-row', { hasText: '开荒测试' });

  // add a sub-item: the 所属地图 select is available like in 任务 group
  await parentRow.getByRole('button', { name: '添加子项' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.locator('#item-map')).toBeVisible();
  await expect(modal.locator('#item-map option')).toHaveCount(3); // 未指定地图 + 四号谷地 + 武陵
  await modal.locator('#item-map').selectOption({ label: '四号谷地' });
  await modal.locator('#item-name').fill('矿点');
  await modal.locator('#item-price').fill('20');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();

  await parentRow.getByRole('button', { name: '展开子项 开荒测试' }).click();
  const childRow = card.locator('.price-children .child-row', { hasText: '矿点' });
  await expect(childRow).toContainText('地图：四号谷地');
  await expect(childRow.locator('.price-item-price')).toContainText('¥20.00');

  // edit the sub-item: map value is loaded and can be changed to another category
  await childRow.getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.locator('#item-map')).toBeVisible();
  await expect(modal.locator('#item-map')).toHaveValue(/.+/);
  await expect(modal.locator('#item-map option:checked')).toHaveText('四号谷地');
  await modal.locator('#item-map').selectOption({ label: '武陵' });
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(childRow).toContainText('地图：武陵');
  await expect(childRow).not.toContainText('地图：四号谷地');

  // clearing the map is also possible
  await childRow.getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-map').selectOption({ label: '未指定地图' });
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(childRow).not.toContainText('地图：');
});
